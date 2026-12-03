-- Tests de sécurité et de correction. S'exécute après supabase_stub.sql,
-- la migration et seed.sql. Toute assertion qui échoue interrompt le script.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@test', '{"display_name":"Alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test',   '{}'),
  ('00000000-0000-0000-0000-00000000000c', 'prof@test',  '{}'),
  ('00000000-0000-0000-0000-00000000000d', 'admin@test', '{}');
update public.profiles set role = 'instructeur' where id = '00000000-0000-0000-0000-00000000000c';
update public.profiles set role = 'admin'       where id = '00000000-0000-0000-0000-00000000000d';
update public.profiles set consent_at = now()   where id = '00000000-0000-0000-0000-00000000000a';

create function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'ÉCHEC : % aurait dû être refusé', label;
exception when others then
  if sqlerrm like 'ÉCHEC%' then raise; end if;
  raise notice 'ok — refusé : % (%)', label, sqlerrm;
end $$;
grant execute on function pg_temp.expect_error(text, text) to anon, authenticated;

create function pg_temp.expect(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'ÉCHEC : %', label; end if;
  raise notice 'ok — %', label;
end $$;
grant execute on function pg_temp.expect(boolean, text) to anon, authenticated;

-- Réponses : toutes justes pour algorithmique (calculées en superutilisateur).
create temporary table good as
  select a.id as assessment_id,
         jsonb_object_agg(k.question_id::text, k.correct_index) as answers
  from public.assessments a
  join public.assessment_questions aq on aq.assessment_id = a.id
  join public.question_keys k on k.question_id = aq.question_id
  where a.course_id = 'algorithmique'
  group by a.id;
grant select on good to anon, authenticated;

-- ---------------------------------------------------------------- anonyme
set role anon;
select set_config('request.jwt.claim.sub', '', false);

select pg_temp.expect((select count(*) from public.courses) = 27, 'anonyme : 27 formations visibles');
select pg_temp.expect((select count(*) from public.questions) = 14, 'anonyme : 14 questions visibles');
select pg_temp.expect_error('select * from public.question_keys', 'anonyme : lecture des corrigés');
select pg_temp.expect(
  jsonb_array_length(public.get_assessment('ccna1') -> 'questions') = 8
  and not (public.get_assessment('ccna1')::text like '%correct%'),
  'anonyme : get_assessment renvoie 8 questions sans les réponses');
select pg_temp.expect(
  (select (public.submit_assessment(assessment_id, answers) ->> 'score')::int = 6
      and not (public.submit_assessment(assessment_id, answers) ->> 'stored')::boolean
   from good),
  'anonyme : correction 6/6, résultat non enregistré');
select pg_temp.expect_error($$select public.submit_assessment(
  (select assessment_id from good), '{}'::jsonb)$$, 'réponses incomplètes');
select pg_temp.expect_error($$select public.submit_assessment(
  (select assessment_id from good),
  (select jsonb_object_agg(key, 99) from good, jsonb_each(answers)))$$, 'indice hors limites');
select pg_temp.expect_error($$select public.submit_assessment(
  (select assessment_id from good),
  (select jsonb_object_agg(key, 0.5) from good, jsonb_each(answers)))$$, 'indice non entier');
select pg_temp.expect_error($$insert into public.courses (id, title, category) values ('pirate', 'x', 'y')$$,
  'anonyme : création de formation');
select pg_temp.expect_error('select public.delete_my_data()', 'anonyme : delete_my_data');

-- ---------------------------------------------------------------- Alice (consentement donné)
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

select pg_temp.expect((select display_name from public.profiles) = 'Alice', 'Alice : profil créé automatiquement');
select pg_temp.expect((select count(*) from public.profiles) = 1, 'Alice : ne voit que son profil');
select pg_temp.expect((select count(*) from public.question_keys) = 0, 'Alice : aucun corrigé visible');
select pg_temp.expect_error($$update public.profiles set role = 'admin'$$, 'Alice : s''attribuer le rôle admin');
select pg_temp.expect_error($$select public.set_user_role('00000000-0000-0000-0000-00000000000a', 'admin')$$,
  'Alice : set_user_role');
select pg_temp.expect(
  (select (public.submit_assessment(assessment_id, answers) ->> 'stored')::boolean from good),
  'Alice : résultat enregistré');
select pg_temp.expect((select count(*) from public.attempts) = 1 and (select count(*) from public.attempt_answers) = 6,
  'Alice : voit sa tentative et ses 6 réponses');
select pg_temp.expect_error($$insert into public.attempts (user_id, assessment_id, score, total)
  select '00000000-0000-0000-0000-00000000000a', assessment_id, 6, 6 from good$$, 'Alice : falsifier un score');
insert into public.favorites (user_id, course_id) values ('00000000-0000-0000-0000-00000000000a', 'linux');
select pg_temp.expect_error($$insert into public.favorites (user_id, course_id)
  values ('00000000-0000-0000-0000-00000000000b', 'linux')$$, 'Alice : favori au nom de Bob');

-- ---------------------------------------------------------------- Bob (sans consentement)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.expect(
  not (select (public.submit_assessment(assessment_id, answers) ->> 'stored')::boolean from good),
  'Bob : sans consentement, rien n''est enregistré');
select pg_temp.expect((select count(*) from public.attempts) = 0, 'Bob : ne voit pas les résultats d''Alice');
select pg_temp.expect((select count(*) from public.favorites) = 0, 'Bob : ne voit pas les favoris d''Alice');
delete from public.attempts;  -- ne doit rien supprimer chez Alice

-- ---------------------------------------------------------------- Instructeur
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.expect((select count(*) from public.question_keys) = 14, 'instructeur : lit les corrigés');
insert into public.questions (id, competency_id, prompt, options)
  values ('11111111-1111-1111-1111-111111111111', 'algorithmique.tableaux', 'Brouillon ?', array['a','b']);
select pg_temp.expect_error($$insert into public.question_keys (question_id, correct_index)
  values ('11111111-1111-1111-1111-111111111111', 5)$$, 'instructeur : bonne réponse hors options');
select pg_temp.expect_error($$insert into public.courses (id, title, category) values ('nouveau', 'x', 'y')$$,
  'instructeur : création de formation (réservée admin)');
select pg_temp.expect((select count(*) from public.attempts) = 0, 'instructeur : pas d''accès aux résultats individuels');

-- Le brouillon est invisible pour les apprenants.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect((select count(*) from public.questions) = 14, 'anonyme : brouillon invisible');

-- ---------------------------------------------------------------- Admin
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
select public.set_user_role('00000000-0000-0000-0000-00000000000b', 'instructeur');
select pg_temp.expect((select role from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'instructeur',
  'admin : change un rôle');
select pg_temp.expect((select count(*) from public.attempts) = 1, 'admin : voit les résultats');

-- ---------------------------------------------------------------- Effacement par Alice
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select public.delete_my_data();
select pg_temp.expect((select count(*) from public.attempts) = 0 and (select count(*) from public.favorites) = 0
  and (select consent_at from public.profiles) is null, 'Alice : données effacées, consentement retiré');

reset role;
select pg_temp.expect((select count(*) from public.attempt_answers) = 0, 'réponses supprimées en cascade');
\echo '==== TOUS LES TESTS SONT PASSÉS ===='
