# Base de données Supabase — Bitopée

Ce dossier contient le schéma de la future version Vercel + Supabase. Il n'a **aucun effet sur le site GitHub Pages actuel**, qui continue de lire `courses.json` et `assessments.json`.

## Contenu

| Fichier | Rôle |
|---|---|
| `migrations/20261202000000_schema_initial.sql` | Tables, règles d'accès (RLS) et fonctions de correction |
| `seed.sql` | Données initiales, **générées** depuis `courses.json` et `assessments.json` |
| `tests/` | Tests de sécurité exécutables sur un PostgreSQL local |

## Modèle de données

```
profiles ─┬─ attempts ── attempt_answers ──┐
          └─ favorites ── courses          │
                            │              │
                      competencies ── questions ── question_keys (corrigés)
                            │              │
            competency_prerequisites   assessment_questions ── assessments ── courses
```

- **courses** : le catalogue (reprend `courses.json`).
- **competencies** : le référentiel de compétences. L'identifiant est stable et lisible, par exemple `ccna1.ipv4`. Les prérequis sont dans `competency_prerequisites`.
- **questions** : la banque de questions, rattachées à une compétence. Chaque question a une difficulté (1 à 3), une version et un statut (`brouillon` → `validee` → `archivee`).
- **question_keys** : la bonne réponse et la correction, **dans une table séparée et invisible pour les apprenants**.
- **assessments** et **assessment_questions** : les tests et leurs questions. Il y a un seul test de positionnement actif par formation.
- **attempts** et **attempt_answers** : les résultats, enregistrés uniquement par la fonction de correction.
- **profiles** : un profil par compte, avec un rôle (`apprenant`, `instructeur` ou `admin`) et la date du consentement.

## Qui peut faire quoi

| | Anonyme | Apprenant | Instructeur | Admin |
|---|---|---|---|---|
| Voir le catalogue et les questions validées | ✓ | ✓ | ✓ | ✓ |
| Passer un test (correction côté serveur) | ✓ (rien n'est enregistré) | ✓ | ✓ | ✓ |
| Voir les bonnes réponses avant de répondre | ✗ | ✗ | ✓ | ✓ |
| Enregistrer ses résultats | ✗ | ✓ s'il a donné son consentement | ✓ | ✓ |
| Voir les résultats des autres | ✗ | ✗ | ✗ (à prévoir avec les groupes) | ✓ |
| Gérer les questions et les compétences | ✗ | ✗ | ✓ | ✓ |
| Gérer les formations et les rôles | ✗ | ✗ | ✗ | ✓ |

## Fonctions appelées par l'application

- `get_assessment(course_id)` renvoie le test de positionnement actif, sans les réponses.
- `submit_assessment(assessment_id, answers)` corrige le test. Le paramètre `answers` a la forme `{"<question_id>": indice}`. La fonction renvoie le score, et pour chaque question la bonne réponse, la correction et le lien vers le module à revoir.
- `delete_my_data()` efface tous les résultats et favoris de l'utilisateur, et retire son consentement.
- `set_user_role(user_id, role)` change le rôle d'un utilisateur. Réservé aux admins.

Exemple côté client (supabase-js) :

```js
const { data: test } = await supabase.rpc('get_assessment', { p_course_id: 'ccna1' })
const { data: bilan } = await supabase.rpc('submit_assessment', {
  p_assessment_id: test.id,
  p_answers: { [test.questions[0].id]: 2 /* , ... */ },
})
```

## Mise en place sur Supabase

1. Créer un projet sur [supabase.com](https://supabase.com). La région Europe (Paris ou Francfort) est conseillée pour les données des apprenants.
2. Dans **SQL Editor**, exécuter **dans l'ordre** les fichiers de `migrations/` (`20261202000000_schema_initial.sql`, puis `20261202120000_droits_api.sql`), puis `seed.sql`.
   On peut aussi utiliser la CLI : `supabase link --project-ref <ref>`, puis `supabase db push`, puis exécuter `seed.sql`.
3. Créer son compte, puis se nommer admin une seule fois depuis le SQL Editor :
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'votre@email');
   ```

**Ne jamais exécuter `tests/supabase_stub.sql` sur un vrai projet.** Ce fichier imite Supabase pour les tests locaux.

## Mettre à jour les données initiales

Après une modification de `courses.json` ou `assessments.json` :

```bash
python3 scripts/generate_seed.py
```

Le seed peut être rejoué sans risque : il met à jour les données sans créer de doublons.

## Tester en local

```bash
scripts/test_db.sh   # nécessite PostgreSQL 15+ (initdb, pg_ctl, psql)
```

Le script crée une base jetable et vérifie notamment les points suivants :

- les corrigés sont invisibles pour les apprenants ;
- personne ne peut falsifier un score ;
- un apprenant ne voit pas les résultats des autres ;
- le consentement est respecté ;
- l'effacement des données fonctionne.

## ⚠️ À savoir : les corrigés et le dépôt public

Ce dépôt est public. Les bonnes réponses de `assessments.json`, et donc de `seed.sql`, y sont visibles. La correction côté serveur empêche de lire les réponses *depuis l'application*, mais pas depuis GitHub.

Pour les **nouvelles** questions, il faudra donc les saisir directement dans Supabase, via l'interface instructeur à venir, ou les garder dans un dépôt privé, et ne plus les ajouter à `assessments.json`.
