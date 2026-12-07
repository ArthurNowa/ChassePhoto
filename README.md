# 📸 Chasse Photo — Starter

Application Web responsive pour un concours photo entre amis. **Code de départ** prêt à commiter dans Git : sujets, soumissions, votes, scores, authentification et stockage privé.

## Ce qui fonctionne

- Mode démo **sans configuration** pour explorer l'interface et simuler l'envoi de photos / votes (données perdues au rechargement).
- Mode connecté via Supabase Auth (lien par email), invitations, concours, sujets et galerie.
- Un sujet rapporte ses points de trouvaille **une seule fois par joueur**, même avec plusieurs photos.
- Une étoile par votant et sujet ; possibilité de modifier ou retirer le vote ; pas de vote pour soi.
- Bonus **+2** pour la photo la plus votée d'un sujet si au moins **2 joueurs différents** ont soumis une photo, si elle obtient au moins un vote et s'il n'y a **pas d'égalité**.
- Photos compressées côté navigateur (WebP, dimension max 1800px), stockées dans un bucket privé.
- Interface mobile et déploiement GitHub Pages par GitHub Actions.

## Pré-requis

Node.js 20.19+ ou 22.12+, npm, compte Supabase, dépôt GitHub.

## Installation en local

```bash
npm install
cp .env.example .env
npm run dev
```

Ouvre l'URL affichée. Tant que les clés Supabase ne sont pas présentes, l'application reste en **mode démo**.

## Activer Supabase

1. Crée un projet sur https://supabase.com/.
2. Dans **SQL Editor**, exécute `supabase/migrations/001_initial.sql`.
3. Dans **Authentication > URL Configuration**, renseigne l'URL locale et l'URL GitHub Pages dans les redirections autorisées. Assure-toi que la connexion email par lien est activée et configure le fournisseur email avant de donner accès à un groupe.
4. Copie **Project URL** et la clé publique **anon / publishable** dans `.env` : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`. **Jamais la clé `service_role` ou une clé secrète !**
5. Dans SQL Editor, adapte et exécute l'exemple `supabase/seed_example.sql`. Le premier résultat te fournit l'UUID du concours. Remplace le code d'invitation fictif avant toute utilisation réelle. Le hash est stocké, pas le code en clair.
6. Ajoute les sujets par SQL ou via l'outil d'import CSV ci-dessous.
7. Ouvre l'application, connecte-toi avec ton email, rejoins le concours avec son UUID et son code. Les autres joueurs feront pareil.
8. Pour devenir administrateur, mets ton rôle à `admin` via SQL Editor après avoir rejoint le concours.

### Import des sujets depuis un CSV

Un petit utilitaire produit des instructions SQL à partir d'un CSV (séparateur `;`, entêtes `category;title;points;description`). Pour l'utiliser :

```bash
python scripts/csv_to_sql.py sujets.csv TON_UUID_CONCOURS > sujets.sql
```

Les catégories attendues sont `faune`, `fun`, `souvenirs`. Vérifie le fichier produit avant de l'exécuter dans SQL Editor.

## Mettre en ligne avec GitHub Pages

1. Crée un dépôt GitHub et pousse le projet sur la branche `main`.
2. Dans **Settings > Pages**, sélectionne **GitHub Actions** comme source.
3. Dans **Settings > Secrets and variables > Actions > Variables**, crée `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publique uniquement).
4. Le workflow `.github/workflows/deploy.yml` construit et publie automatiquement le site à chaque push.
5. Ajoute `https://UTILISATEUR.github.io/NOM_DU_DEPOT/` aux URL de redirection Supabase Auth.
6. Si tu utilises un domaine personnalisé ou un dépôt `UTILISATEUR.github.io`, adapte `VITE_BASE_PATH` dans le workflow à `/`.

La configuration GitHub Pages suit la recommandation officielle de Vite : https://vite.dev/guide/static-deploy.html.

## Organisation du code

```
src/main.js        Interface, écrans et interactions
src/style.css      Design responsive
src/api.js         Supabase, upload et authentification
src/scoring.js     Calcul pur des scores et bonus
src/demo.js        Données de démonstration
supabase/          Schéma SQL, RLS et exemple de concours
scripts/           Import CSV -> SQL
.github/workflows/ Déploiement automatique
```

## Règles importantes et limites de cette V0.1

- Les **trouvailles sont acceptées provisoirement** lors de l'envoi. La vérification du contenu des photos reste humaine. Un admin peut rejeter une soumission dans Supabase (status=`rejected`), mais l'interface de modération n'est pas encore créée.
- Le **Hall of Fame** (+5/+5), les votes « plus drôle » distincts, la gestion graphique des éditions et des sujets, l'export des albums et les notifications ne sont **pas encore implémentés**.
- Les scores des bonus sont calculés dans le navigateur à partir des votes et peuvent évoluer en direct. Pour figer un palmarès après la clôture, prévoir une table de résultats officielle et un départage des égalités.
- **Les uploads retirent les métadonnées EXIF** via réencodage canvas ; la date réelle de prise de vue n'est pas vérifiée automatiquement. Éviter de se reposer sur le nom ou la date de fichier pour vérifier le règlement.
- Le stockage est privé, mais **tous les membres d'une édition peuvent voir ses photos**.
- La fermeture du concours bloque les nouvelles soumissions et les nouveaux votes dans la BDD, pas seulement dans l'interface.
- Pas de contrôle automatique du nombre de sujets à 20, ni des totaux à 100 points : tu peux changer le contenu via Supabase.
- Les clés publiques et URL de Supabase sont destinées au navigateur ; c'est la **RLS**, pas la dissimulation de la clé, qui protège les données.
- Les limites de quota d'un hébergement gratuit et de l'envoi d'emails devront être vérifiées avant un usage réel. Les suppressions de stockage et les insertions SQL ne sont pas atomiques : un nettoyage des fichiers orphelins pourra être ajouté.
- Ne pas soumettre de photos de personnes sans leur accord ; cadrer dans les règles l'utilisation des photos et leur suppression après le concours.

## Vérification

```bash
npm run check
npm run build
```

> **Validation actuelle :** syntaxe JavaScript et Python contrôlée. La construction `npm run build` devra être vérifiée après `npm install` dans un environnement disposant du registre npm ; elle n’a pas été exécutée dans le conteneur de génération.
