# Bitopée — Comprendre avant de produire

Portail des formations informatiques, une initiative pédagogique de Maha Naceur.

Le site est fait de fichiers HTML et JavaScript, sans framework ni étape de build. Les données sont stockées dans **Supabase**, avec un repli automatique sur `courses.json` et `assessments.json` si le service ne répond pas. Le site peut être publié sur **Vercel** ou sur **GitHub Pages**.

## Organisation

| Fichier | Rôle |
|---|---|
| `index.html` + `assets/portal.js` | Catalogue, filtres, recherche, favoris |
| `formation.html` + `assets/formation.js` | Fiche d'une formation et test de positionnement corrigé par le serveur |
| `compte.html` + `assets/compte.js` | Connexion, inscription, consentement, résultats, effacement des données |
| `assets/codevia.js` | Bibliothèque commune : accès à Supabase (API et comptes), thème, utilitaires |
| `assets/config.js` | Adresse du projet Supabase et clé **publique** |
| `api/delete-account.js` | Fonction serveur Vercel : suppression du compte (utilise la clé secrète) |
| `supabase/` | Schéma de la base, données initiales, tests ([documentation](supabase/README.md)) |

## Publication sur Vercel

1. Sur [vercel.com](https://vercel.com), se connecter avec GitHub, puis cliquer sur **Add New → Project** et importer ce dépôt.
   - Framework : *Other*.
   - Laisser vides la commande de build et le dossier de sortie.
2. Dans **Settings → Environment Variables**, ajouter les deux variables suivantes. Elles ne servent qu'à la suppression de compte :
   - `SUPABASE_URL` : `https://odrmkpnqsmcdbtbstchp.supabase.co`
   - `SUPABASE_SECRET_KEY` : la clé secrète, dans Supabase → Project Settings → API Keys → *Secret keys*. **Elle ne doit jamais figurer dans le code.**
3. Redéployer le projet pour que les variables soient prises en compte.
4. Dans Supabase → **Authentication → URL Configuration** :
   - *Site URL* : l'adresse Vercel du site, par exemple `https://bitopee.vercel.app`.
   - *Redirect URLs* : ajouter `https://<adresse-vercel>/**`, ainsi que l'adresse GitHub Pages si elle reste utilisée.

Ensuite, chaque modification fusionnée dans `main` est publiée automatiquement. Chaque pull request reçoit aussi sa propre adresse de prévisualisation.

## Publication sur GitHub Pages (version actuelle)

Dans Settings → Pages, choisir *Deploy from a branch*, puis `main` et `/ (root)`. Ne pas ajouter de second workflow Pages.

Tout fonctionne sur GitHub Pages, sauf la suppression de compte, qui a besoin d'une fonction serveur. Les apprenants peuvent quand même effacer toutes leurs données.

## Comptes et e-mails

L'envoi d'e-mails intégré à Supabase est limité à quelques messages par heure. Ces e-mails servent à confirmer l'inscription et à réinitialiser un mot de passe. Avant d'ouvrir le site à une classe, configurer un service d'envoi dans Supabase → Authentication → SMTP Settings (par exemple Brevo ou Resend, qui ont des offres gratuites).

## Catalogue et questions

- **Formations** : on peut les modifier directement dans Supabase, dans le Table Editor, table `courses`. On peut aussi modifier `courses.json` puis régénérer `supabase/seed.sql` avec `python3 scripts/generate_seed.py`. Il faut garder `courses.json` à jour : c'est la copie de secours affichée si Supabase ne répond pas.
- **Questions** : les nouvelles questions se saisissent dans Supabase et non dans `assessments.json`, sinon leurs réponses deviennent publiques sur GitHub (voir [supabase/README.md](supabase/README.md)).
- Ne pas copier les contenus de dépôts privés vers le portail public. Vérifier les droits de redistribution avant toute publication de ressources ou de corrigés.

## Charte

`assets/theme.css` contient les couleurs, les cartes et les styles adaptés au mobile. Le mode sombre utilise la même clé locale que le cours CCNA : le choix est donc partagé lorsque les sites ont la même origine.

## Philosophie

Les fondamentaux de l'informatique à l'ère de l'intelligence artificielle. Voir [MANIFESTE.md](MANIFESTE.md).
