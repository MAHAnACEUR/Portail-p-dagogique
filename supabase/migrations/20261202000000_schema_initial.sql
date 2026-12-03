-- =============================================================================
-- Codevia : schéma initial Supabase
-- -----------------------------------------------------------------------------
-- Principes :
--   * Le catalogue et les questions validées sont lisibles par tous (même sans
--     compte), comme dans la version GitHub Pages.
--   * Les bonnes réponses et les corrections sont stockées à part
--     (question_keys) et ne sont JAMAIS lisibles directement par un apprenant :
--     la correction passe par la fonction submit_assessment(), exécutée côté
--     serveur.
--   * Un apprenant ne voit que ses propres résultats et favoris, et peut les
--     effacer à tout moment (delete_my_data).
--   * Les résultats ne sont enregistrés que pour un utilisateur connecté ayant
--     donné son consentement (profiles.consent_at).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('apprenant', 'instructeur', 'admin');

create type public.course_status as enum (
  'disponible',
  'en_preparation',
  'a_developper',
  'version_independante'
);

create type public.question_status as enum ('brouillon', 'validee', 'archivee');

-- -----------------------------------------------------------------------------
-- Utilitaire : mise à jour automatique de updated_at
-- -----------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profils (1 ligne par compte Supabase Auth)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  role         public.user_role not null default 'apprenant',
  -- Date à laquelle l'utilisateur a accepté l'enregistrement de ses résultats.
  -- null = aucun résultat n'est conservé côté serveur.
  consent_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Création automatique du profil à l'inscription.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(new.raw_user_meta_data ->> 'display_name', 80));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Fonctions de rôle. SECURITY DEFINER pour lire profiles sans boucler sur ses
-- propres règles RLS.
create function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('instructeur', 'admin')
  );
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- -----------------------------------------------------------------------------
-- Catalogue des formations (reprend courses.json)
-- -----------------------------------------------------------------------------
create table public.courses (
  id          text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text not null,
  category    text not null,
  icon        text not null default 'code',
  description text not null default '',
  meta        text,
  topics      text[] not null default '{}',
  url         text check (url is null or url ~ '^https://'),
  status      public.course_status not null default 'en_preparation',
  position    integer not null default 0,
  published   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index courses_category_idx on public.courses (category);

create trigger courses_updated_at
  before update on public.courses
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Référentiel de compétences (étape 1 de la feuille de route)
-- -----------------------------------------------------------------------------
create table public.competencies (
  -- Identifiant stable et lisible : "<cours>.<notion>", ex. "ccna1.ipv4".
  id          text primary key check (id ~ '^[a-z0-9-]+\.[a-z0-9-]+$'),
  course_id   text not null references public.courses (id) on delete cascade,
  title       text not null,
  description text,
  -- 1 = découverte, 2 = consolidation, 3 = maîtrise
  level       smallint not null default 1 check (level between 1 and 3),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (course_id, title)
);

create index competencies_course_idx on public.competencies (course_id);

create trigger competencies_updated_at
  before update on public.competencies
  for each row execute function public.set_updated_at();

create table public.competency_prerequisites (
  competency_id   text not null references public.competencies (id) on delete cascade,
  prerequisite_id text not null references public.competencies (id) on delete cascade,
  primary key (competency_id, prerequisite_id),
  check (competency_id <> prerequisite_id)
);

-- -----------------------------------------------------------------------------
-- Banque de questions
-- -----------------------------------------------------------------------------
create table public.questions (
  id            uuid primary key default gen_random_uuid(),
  competency_id text not null references public.competencies (id) on delete restrict,
  prompt        text not null,
  options       text[] not null check (cardinality(options) between 2 and 8),
  difficulty    smallint not null default 1 check (difficulty between 1 and 3),
  -- Lien relatif vers le module du cours à revoir (résolu par rapport à courses.url).
  link          text,
  status        public.question_status not null default 'brouillon',
  version       integer not null default 1,
  created_by    uuid references public.profiles (id) on delete set null,
  validated_by  uuid references public.profiles (id) on delete set null,
  validated_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index questions_competency_idx on public.questions (competency_id);

create trigger questions_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

-- Bonne réponse et correction : table séparée, invisible pour les apprenants.
create table public.question_keys (
  question_id   uuid primary key references public.questions (id) on delete cascade,
  correct_index smallint not null check (correct_index >= 0),
  explanation   text not null default ''
);

-- Garantit que correct_index désigne une option existante.
create function public.check_question_key()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  n integer;
begin
  if tg_table_name = 'question_keys' then
    select cardinality(options) into n from public.questions where id = new.question_id;
    if new.correct_index >= n then
      raise exception 'correct_index % hors limites (% options)', new.correct_index, n;
    end if;
  else -- questions : les options ont changé
    if exists (
      select 1 from public.question_keys k
      where k.question_id = new.id and k.correct_index >= cardinality(new.options)
    ) then
      raise exception 'La bonne réponse de la question % ne correspond plus à une option', new.id;
    end if;
  end if;
  return new;
end;
$$;

create trigger question_keys_check
  before insert or update on public.question_keys
  for each row execute function public.check_question_key();

create trigger questions_options_check
  before update of options on public.questions
  for each row execute function public.check_question_key();

-- -----------------------------------------------------------------------------
-- Tests (positionnement, puis éventuellement d'autres types)
-- -----------------------------------------------------------------------------
create table public.assessments (
  id         uuid primary key default gen_random_uuid(),
  course_id  text not null references public.courses (id) on delete cascade,
  kind       text not null default 'positionnement'
             check (kind in ('positionnement', 'entrainement', 'evaluation')),
  title      text not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Un seul test de positionnement actif par formation.
create unique index assessments_one_active_positioning
  on public.assessments (course_id)
  where is_active and kind = 'positionnement';

create trigger assessments_updated_at
  before update on public.assessments
  for each row execute function public.set_updated_at();

create table public.assessment_questions (
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  question_id   uuid not null references public.questions (id) on delete restrict,
  position      integer not null default 0,
  primary key (assessment_id, question_id)
);

create index assessment_questions_question_idx on public.assessment_questions (question_id);

-- -----------------------------------------------------------------------------
-- Résultats des apprenants
-- -----------------------------------------------------------------------------
create table public.attempts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  score         integer not null check (score >= 0),
  total         integer not null check (total > 0 and score <= total),
  submitted_at  timestamptz not null default now()
);

create index attempts_user_idx on public.attempts (user_id, submitted_at desc);
create index attempts_assessment_idx on public.attempts (assessment_id);

create table public.attempt_answers (
  attempt_id   uuid not null references public.attempts (id) on delete cascade,
  question_id  uuid not null references public.questions (id) on delete restrict,
  chosen_index smallint not null,
  is_correct   boolean not null,
  primary key (attempt_id, question_id)
);

create index attempt_answers_question_idx on public.attempt_answers (question_id);

create table public.favorites (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  course_id  text not null references public.courses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

create index favorites_course_idx on public.favorites (course_id);

-- =============================================================================
-- Row Level Security
-- =============================================================================
alter table public.profiles                 enable row level security;
alter table public.courses                  enable row level security;
alter table public.competencies             enable row level security;
alter table public.competency_prerequisites enable row level security;
alter table public.questions                enable row level security;
alter table public.question_keys            enable row level security;
alter table public.assessments              enable row level security;
alter table public.assessment_questions     enable row level security;
alter table public.attempts                 enable row level security;
alter table public.attempt_answers          enable row level security;
alter table public.favorites                enable row level security;

-- Profils : chacun voit et modifie le sien ; les admins voient tout et gèrent les rôles.
create policy "profil : lecture du sien" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "profil : mise à jour du sien" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()))
  with check (id = (select auth.uid()) or (select public.is_admin()));

-- Le rôle n'est modifiable que par un admin (la RLS est par ligne, pas par
-- colonne : on restreint donc les colonnes modifiables via les privilèges).
revoke update on public.profiles from anon, authenticated;
grant update (display_name, consent_at) on public.profiles to authenticated;

create function public.set_user_role(p_user_id uuid, p_role public.user_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé aux administrateurs' using errcode = '42501';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
end;
$$;

-- Catalogue : lecture publique des formations publiées, écriture admin.
create policy "formations : lecture publique" on public.courses
  for select to anon, authenticated
  using (published or (select public.is_staff()));

create policy "formations : gestion admin" on public.courses
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Référentiel : lecture publique, écriture instructeurs/admins.
create policy "compétences : lecture publique" on public.competencies
  for select to anon, authenticated using (true);

create policy "compétences : gestion équipe" on public.competencies
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

create policy "prérequis : lecture publique" on public.competency_prerequisites
  for select to anon, authenticated using (true);

create policy "prérequis : gestion équipe" on public.competency_prerequisites
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- Questions : seules les questions validées sont publiques.
create policy "questions : lecture des validées" on public.questions
  for select to anon, authenticated
  using (status = 'validee' or (select public.is_staff()));

create policy "questions : gestion équipe" on public.questions
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- Corrigés : équipe uniquement. Aucun accès anonyme, même en lecture.
revoke all on public.question_keys from anon;

create policy "corrigés : équipe uniquement" on public.question_keys
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- Tests : lecture publique des tests actifs.
create policy "tests : lecture des actifs" on public.assessments
  for select to anon, authenticated
  using (is_active or (select public.is_staff()));

create policy "tests : gestion équipe" on public.assessments
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

create policy "questions des tests : lecture publique" on public.assessment_questions
  for select to anon, authenticated using (true);

create policy "questions des tests : gestion équipe" on public.assessment_questions
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- Résultats : chacun lit et efface les siens. Aucune insertion directe :
-- les résultats sont écrits uniquement par submit_assessment().
-- (Accès instructeur à prévoir avec la notion de groupe/classe.)
create policy "tentatives : lecture des siennes" on public.attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "tentatives : effacement des siennes" on public.attempts
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "réponses : lecture des siennes" on public.attempt_answers
  for select to authenticated
  using (exists (
    select 1 from public.attempts a
    where a.id = attempt_id
      and (a.user_id = (select auth.uid()) or (select public.is_admin()))
  ));

revoke insert, update on public.attempts, public.attempt_answers from anon, authenticated;

-- Favoris : chacun gère les siens.
create policy "favoris : gestion des siens" on public.favorites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- =============================================================================
-- Fonctions appelées par l'application (RPC)
-- =============================================================================

-- Renvoie le test de positionnement actif d'une formation, SANS les réponses.
-- SECURITY INVOKER : les règles RLS ci-dessus s'appliquent.
create function public.get_assessment(p_course_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id,
    'course_id', a.course_id,
    'title', a.title,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'competency_id', q.competency_id,
               'topic', c.title,
               'prompt', q.prompt,
               'options', to_jsonb(q.options)
             ) order by aq.position)
      from public.assessment_questions aq
      join public.questions q on q.id = aq.question_id and q.status = 'validee'
      join public.competencies c on c.id = q.competency_id
      where aq.assessment_id = a.id
    ), '[]'::jsonb)
  )
  from public.assessments a
  where a.course_id = p_course_id and a.kind = 'positionnement' and a.is_active
  limit 1;
$$;

-- Corrige un test côté serveur.
--   p_answers : objet JSON {"<question_id>": <indice choisi>, ...}
-- Renvoie le score et, pour chaque question, la bonne réponse et la correction.
-- Le résultat n'est enregistré que si l'utilisateur est connecté et a donné
-- son consentement ; sinon il est seulement renvoyé (mode anonyme).
create function public.submit_assessment(p_assessment_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := auth.uid();
  v_store      boolean;
  v_attempt_id uuid;
  v_total      integer;
  v_answered   integer;
  v_score      integer;
  v_results    jsonb;
begin
  if not exists (
    select 1 from public.assessments where id = p_assessment_id and is_active
  ) then
    raise exception 'Test introuvable ou inactif' using errcode = 'P0002';
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Réponses invalides : objet JSON attendu' using errcode = '22023';
  end if;

  create temporary table if not exists pg_temp.graded (
    question_id   uuid,
    position      integer,
    competency_id text,
    topic         text,
    prompt        text,
    options       text[],
    link          text,
    correct_index smallint,
    explanation   text,
    chosen        smallint
  ) on commit drop;
  truncate pg_temp.graded;

  insert into pg_temp.graded
  select q.id, aq.position, q.competency_id, c.title, q.prompt, q.options, q.link,
         k.correct_index, k.explanation,
         case
           when jsonb_typeof(p_answers -> q.id::text) = 'number'
            and (p_answers ->> q.id::text)::numeric = trunc((p_answers ->> q.id::text)::numeric)
            and (p_answers ->> q.id::text)::numeric between 0 and cardinality(q.options) - 1
           then (p_answers ->> q.id::text)::smallint
         end
  from public.assessment_questions aq
  join public.questions q      on q.id = aq.question_id and q.status = 'validee'
  join public.question_keys k  on k.question_id = q.id
  join public.competencies c   on c.id = q.competency_id
  where aq.assessment_id = p_assessment_id;

  select count(*), count(chosen), count(*) filter (where chosen = correct_index)
    into v_total, v_answered, v_score
  from pg_temp.graded;

  if v_total = 0 then
    raise exception 'Ce test ne contient aucune question' using errcode = 'P0002';
  end if;
  if v_answered <> v_total then
    raise exception 'Toutes les questions doivent recevoir une réponse valide (% / %)',
      v_answered, v_total using errcode = '22023';
  end if;

  v_store := v_uid is not null and exists (
    select 1 from public.profiles where id = v_uid and consent_at is not null
  );

  if v_store then
    insert into public.attempts (user_id, assessment_id, score, total)
    values (v_uid, p_assessment_id, v_score, v_total)
    returning id into v_attempt_id;

    insert into public.attempt_answers (attempt_id, question_id, chosen_index, is_correct)
    select v_attempt_id, question_id, chosen, chosen = correct_index
    from pg_temp.graded;
  end if;

  select jsonb_agg(jsonb_build_object(
           'question_id', question_id,
           'competency_id', competency_id,
           'topic', topic,
           'prompt', prompt,
           'options', to_jsonb(options),
           'chosen', chosen,
           'correct_index', correct_index,
           'is_correct', chosen = correct_index,
           'explanation', explanation,
           'link', link
         ) order by position)
    into v_results
  from pg_temp.graded;

  return jsonb_build_object(
    'assessment_id', p_assessment_id,
    'attempt_id', v_attempt_id,
    'stored', v_store,
    'score', v_score,
    'total', v_total,
    'results', v_results
  );
end;
$$;

-- Droit à l'effacement : supprime tous les résultats et favoris de l'utilisateur
-- connecté et retire son consentement. (La suppression du compte lui-même
-- passera par une route serveur avec la clé service_role.)
create function public.delete_my_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  delete from public.attempts  where user_id = v_uid;
  delete from public.favorites where user_id = v_uid;
  update public.profiles set consent_at = null where id = v_uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution des fonctions
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.get_assessment(text)             to anon, authenticated;
grant execute on function public.submit_assessment(uuid, jsonb)   to anon, authenticated;
grant execute on function public.delete_my_data()                 to authenticated;
grant execute on function public.set_user_role(uuid, public.user_role) to authenticated;
-- Utilisées dans les règles RLS : doivent rester exécutables.
grant execute on function public.is_staff()                       to anon, authenticated;
grant execute on function public.is_admin()                       to anon, authenticated;
