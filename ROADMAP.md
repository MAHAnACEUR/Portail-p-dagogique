# Feuille de route pédagogique

Bitopée — Une initiative pédagogique de Maha Naceur.

## Prototype GitHub Pages
- Catalogue de 27 formations et fiches individuelles.
- Tests de positionnement facultatifs : CCNA et algorithmique (banques initiales). Les autres fiches affichent un état en préparation.
- Bilan déterministe, recommandations par notion, corrections et stockage local effaçable.
- Aucun compte, aucune IA, aucune donnée transmise à un service externe par le test.

## Évolution envisagée
1. Référentiel de compétences stable (identifiants de compétence, modules, prérequis, niveaux, preuves).
2. Questions originales versionnées, plusieurs items par compétence, difficulté, corrections, validation instructeur.
3. Migration applicative vers Vercel ; comptes et données dans Supabase avec contrôle d’accès par utilisateur.
4. Correction objective côté serveur, IA optionnelle pour expliquer et recommander des contenus à partir du référentiel ; ne pas exposer de clé IA dans le navigateur.
5. Tableau de bord apprenant et instructeur, consentement, effacement des données, contrôle des recommandations et validation pédagogique.

### Avancement
- **Schéma Supabase prêt, pas encore déployé** (`supabase/`). Il couvre le référentiel de compétences et ses prérequis, les questions versionnées avec leur circuit de validation et leurs corrigés invisibles pour les apprenants. Il comprend aussi la correction côté serveur, les rôles apprenant, instructeur et admin, ainsi que le consentement et l'effacement des données. Le site GitHub Pages n'est pas modifié.
- Reste à faire : application Vercel branchée sur Supabase, notion de groupe ou classe pour l'accès instructeur, tableaux de bord, suppression complète du compte, IA optionnelle.

Les seuils de positionnement sont indicatifs et doivent être validés avant un usage d’évaluation formelle.

## Méthode Bitopée
Comprendre, raisonner, construire, collaborer avec l’IA, vérifier et maîtriser, devenir autonome. Les activités IA doivent comporter une validation explicite des résultats et ne remplacent pas les exercices fondamentaux. Voir MANIFESTE.md.
