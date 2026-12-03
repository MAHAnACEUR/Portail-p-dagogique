-- =============================================================================
-- Droits d'accès explicites pour l'API (rôles anon, authenticated, service_role)
-- -----------------------------------------------------------------------------
-- Les projets Supabase récents n'accordent plus automatiquement de droits sur
-- les nouvelles tables du schéma public. On les déclare donc explicitement.
-- Les règles RLS de la migration initiale filtrent ensuite les lignes : ces
-- droits disent « quelles opérations sont possibles », la RLS « sur quelles
-- lignes ».
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- Contenu public : lecture pour tous.
grant select on
  public.courses,
  public.competencies,
  public.competency_prerequisites,
  public.questions,
  public.assessments,
  public.assessment_questions
to anon, authenticated;

-- Gestion du contenu (la RLS réserve l'écriture aux instructeurs et admins).
grant insert, update, delete on
  public.courses,
  public.competencies,
  public.competency_prerequisites,
  public.questions,
  public.assessments,
  public.assessment_questions
to authenticated;

-- Corrigés : aucun droit pour anon ; la RLS réserve l'accès à l'équipe.
grant select, insert, update, delete on public.question_keys to authenticated;

-- Profils : lecture (le sien), et seulement deux colonnes modifiables.
grant select on public.profiles to authenticated;
grant update (display_name, consent_at) on public.profiles to authenticated;

-- Résultats : lecture et effacement des siens ; jamais d'écriture directe.
grant select, delete on public.attempts to authenticated;
grant select on public.attempt_answers to authenticated;

-- Favoris.
grant select, insert, delete on public.favorites to authenticated;

-- Rôle serveur (clé secrète, jamais dans le navigateur) : accès complet.
grant all on all tables in schema public to service_role;
