# 📸 ChassePhoto — Version sans Vite

Application Web HTML/CSS/JavaScript pour une chasse photo entre amis. **Aucune compilation, aucun npm, aucun serveur Node.js requis.** Compatible avec une publication directe sur GitHub Pages.

## Démarrage rapide sur GitHub Pages

1. Remplace les fichiers du dépôt par **le contenu** de ce dossier (pas le dossier lui-même). Conserve `index.html` à la racine.
2. Dans GitHub, ouvre **Settings → Pages**.
3. Choisis **Source : Deploy from a branch**, puis **main** et **/(root)**.
4. Le site sera accessible à `https://ArthurNowa.github.io/ChassePhoto/`.
5. Laisse `src/config.js` vide pour explorer le **mode démo** sans compte ni base de données.

**Important :** supprime l'ancien fichier `.github/workflows/deploy.yml` s'il existe encore sur le dépôt. Cette archive n'en contient pas. Sinon, l'ancien workflow pourrait entrer en conflit avec le déploiement par branche.

## Test en local

Dans le dossier contenant `index.html` :

```bash
python -m http.server 8000
```

Puis ouvre http://localhost:8000/ . Évite d'ouvrir `index.html` par double-clic (`file://`) : les modules JavaScript peuvent être bloqués.

## Connexion Supabase (optionnelle)

1. Crée un projet sur https://supabase.com/.
2. Exécute `supabase/migrations/001_initial.sql` dans le **SQL Editor**.
3. Dans `src/config.js`, renseigne **Project URL** et la clé **publique** `anon`/`publishable`. **Ne mets jamais de clé `service_role`, `secret` ou un mot de passe dans le dépôt.**
4. Configure l'authentification par email et les URL autorisées dans **Authentication → URL Configuration** (inclure l'URL GitHub Pages et l'URL locale si nécessaire).
5. Adapte et exécute `supabase/seed_example.sql` pour créer un concours et un code d'invitation.
6. Pour importer tes sujets depuis un CSV séparé par `;`, lance :

```bash
python scripts/csv_to_sql.py sujets.csv TON_UUID_CONCOURS > sujets.sql
```

Puis exécute le fichier `sujets.sql` généré dans SQL Editor. Les catégories acceptées sont `faune`, `fun`, `souvenirs`.

La bibliothèque Supabase est chargée depuis jsDelivr **uniquement si les deux valeurs de configuration sont renseignées**. La première ouverture en mode connecté nécessite un accès internet à ce CDN. Les photos sont stockées dans un bucket Supabase privé.

## Structure

```text
index.html                  Page d'accueil, référence les CSS et modules JS
favicon.svg                 Icône du site
.nojekyll                   Permet une publication directe GitHub Pages
src/main.js                 Affichage et interactions
src/style.css               Styles et responsive
src/config.js               URL et clé publique Supabase (vides par défaut)
src/api.js                  Authentification, requêtes et stockage Supabase
src/scoring.js              Calcul des points et bonus
src/demo.js                 Données fictives de démonstration
supabase/migrations/        Structure SQL et règles RLS
supabase/seed_example.sql   Exemple de création de concours
scripts/                    Import CSV vers SQL
```

## Fonctionnement / limitations actuelles

- Mode démo sans configuration : photos en mémoire seulement, **perdues au rechargement**.
- Mode connecté : email (lien magique), dépôt des photos, galerie, vote ⭐, classement.
- Points de trouvaille : une seule fois par joueur et par sujet, même si plusieurs photos sont envoyées.
- Bonus **+2** pour la photo la plus votée d'un sujet si au moins **2 joueurs différents** ont soumis, au moins un vote, et pas d'égalité.
- Un vote ⭐ par personne et par sujet ; pas de vote pour sa propre photo.
- Les photos sont réencodées en WebP (1800 px max) avant l'envoi.
- Les points sont provisoires tant que les photos n'ont pas été vérifiées par l'organisateur. Les contenus ne sont **pas reconnus automatiquement**.
- Hall of Fame, vote « drôle » séparé, administration graphique et archivage ne sont **pas encore développés**.
- Les règles de sécurité reposent sur les politiques Supabase RLS du fichier SQL ; revalider leur configuration avec de vrais comptes avant utilisation.
- Ne partage pas de photos de personnes sans leur accord.

## Migration depuis la version Vite

Cette archive est une **conversion de la version initiale**, pas une réécriture fonctionnelle. Les fichiers Vite (`vite.config.js`, `package.json`, `.env.example`, workflow de build) sont retirés. `src/api.js` lit maintenant `src/config.js` et importe Supabase depuis un CDN ; le navigateur charge directement `src/main.js` et `src/style.css`.

Pour remplacer ton dépôt existant, supprime aussi les anciens fichiers obsolètes côté GitHub (un simple upload de l'archive extraite n'efface pas les anciens fichiers).

## Mise à jour : administration des parties

Consulte **[INSTALLATION_ADMIN.md](INSTALLATION_ADMIN.md)** pour installer la migration `002_admin_parties.sql`, créer des parties dans l'interface, importer un CSV et gérer les membres. La nouvelle connexion utilise **email + mot de passe**.
