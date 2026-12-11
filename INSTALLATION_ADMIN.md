# ChassePhoto — Activation de l'administration (version sans Vite)

Cette archive est une **mise à jour complète** de la version sans Vite. Elle ne contient pas les données ou mots de passe de ton projet Supabase. Elle ne modifie pas automatiquement ta base de données existante.

## Étape 0 — Sauvegarder

- Fais une sauvegarde de tes fichiers GitHub (ou crée une branche de secours) et, si tu as des données réelles, un export Supabase.
- Ne rejoue **pas** `001_initial.sql` si tu l'as déjà exécuté.
- Si tu as modifié le code depuis la version fournie précédemment, compare tes changements avant de remplacer les fichiers : l'archive repose sur **ChassePhoto-sans-Vite** et non sur les éventuelles modifications locales non publiées.

## Étape 1 — Appliquer le SQL

Dans le SQL Editor de **ton projet Supabase existant**, exécute **uniquement** :

`supabase/migrations/002_admin_parties.sql`

La migration ajoute : code de partie court, mot de passe facultatif haché, RPC de création/rejoindre, RPC de gestion des rôles et exclusion, politique de mise à jour des parties. Elle retire l'autorisation d'exécuter l'ancienne fonction `join_contest(uuid,text,text)` pour éviter de contourner le nouveau mot de passe.

**Cette migration est prévue pour être exécutée une seule fois après la migration initiale.** Si une commande échoue, ne relance pas aveuglément tout le script : vérifie quelles commandes ont déjà été appliquées.

## Étape 2 — Déployer le site

Remplace les fichiers du dépôt GitHub par le contenu de l'archive. Conserve dans `src/config.js` l'URL Supabase et la **clé publique** de ton projet : ce fichier fourni a des valeurs vides par défaut.

GitHub Pages : `main` / `/(root)`, aucune compilation, aucun Vite.

Ouvre `https://arthurnowa.github.io/ChassePhoto/` et force le rafraîchissement si nécessaire.

## Étape 3 — Authentification email + mot de passe

Le site propose désormais **Connexion** et **Créer un compte** (Supabase Auth). Il s'agit de comptes **email + mot de passe**, pas « pseudo + mot de passe ». Le pseudo public est défini par partie.

Dans Supabase → Authentication → Providers → Email, autorise l'authentification par email. Pour tester sans confirmation email, tu peux désactiver la confirmation **uniquement si tu acceptes les conséquences** (adresses non vérifiées et récupération de compte limitée). Pour un déploiement durable, il vaut mieux conserver la confirmation et configurer l'envoi d'emails.

Dans Authentication → URL Configuration, indique `https://arthurnowa.github.io/ChassePhoto/` comme Site URL et comme redirection autorisée.

Le code de partie et le mot de passe d'invitation ne remplacent pas le compte utilisateur : ils contrôlent seulement l'accès à une partie.

## Étape 4 — Créer une partie

1. Connecte-toi sur le site.
2. Dans **Mes parties**, renseigne le formulaire **Créer une partie**.
3. Tu deviens automatiquement **administrateur de cette partie**.
4. Dans l'onglet **Administration**, ajoute des sujets (un par un ou import CSV).
5. Passe le statut de **Brouillon** à **Ouverte**.
6. Copie le code à 10 caractères, transmets-le à tes amis ; communique aussi le mot de passe d'invitation si tu en as défini un.
7. Les joueurs se créent un compte, puis rejoignent la partie en saisissant code + mot de passe facultatif + pseudo.

Exemple CSV : `scripts/sujets_exemple.csv`. En-têtes obligatoires : `category;title;points;description` ; catégories : `faune`, `fun`, `souvenirs` ; points : 1 à 10. Les guillemets CSV classiques sont gérés, mais **les champs multilignes ne sont pas pris en charge** par cet import simple.

## Opérations d'administration

- **Nom et statut** : brouillon, ouverte, terminée. En brouillon ou terminée, les joueurs ne peuvent pas soumettre de photos ni voter. Seules les parties ouvertes acceptent des inscriptions.
- **Sujets** : ajouter, éditer le titre, la catégorie, le barème et la description ; supprimer un sujet seulement s'il ne possède aucune photo.
- **Joueurs** : promouvoir / rétrograder un membre, retirer un membre (suppression définitive de ses photos et votes).
- **Partage** : copier ou renouveler le code ; ajouter/changer/retirer le mot de passe d'invitation.
- **Créateur** : son rôle admin concerne sa partie. Un joueur promu admin peut aussi gérer sa partie.

### Précautions et limites

- La création/gestion des parties et les rôles sont contrôlés **dans Supabase**, pas simplement masqués dans l'interface JavaScript.
- Pour les **anciennes parties** créées avant cette migration, le code court peut être vide. Ouvre l'onglet Admin puis **Générer un nouveau code**. Le nouveau mécanisme de rejoindre remplace celui par UUID.
- Si un joueur est retiré, le client tente de supprimer ses fichiers Storage avant de supprimer son compte de la partie. Une coupure réseau peut nécessiter un nettoyage manuel des fichiers orphelins dans Supabase Storage.
- Les modifications de barème sur une partie ouverte **recalculent automatiquement les scores**, y compris les résultats déjà obtenus.
- Les règles de vote, les bonus et les photos continuent de fonctionner comme dans le starter ; **le Hall of Fame, le départage manuel et les quotas d'envoi ne sont pas encore implémentés**.
- Sans un projet Supabase configuré, le site garde son **mode démo** ; la gestion de parties n'est disponible qu'en mode connecté.
- Pour une utilisation plus large, prévoir quotas, modération des uploads, limites de taille et protection contre les créations abusives.

## Tests conseillés

1. Crée deux comptes distincts et une partie test.
2. Vérifie que le créateur voit « Administration » et l'autre joueur ne le voit pas.
3. Ajoute trois sujets, puis modifie un barème.
4. Passe la partie en **Ouverte**, teste le code avec et sans mot de passe.
5. Vérifie qu'une personne non membre ne peut pas modifier les sujets par requête directe.
6. Fais envoyer une photo, puis vérifie le score et la galerie.
7. Teste la promotion admin, la clôture du concours et la réouverture.
8. Utilise une partie **de test**, jamais des données importantes, pour tester les exclusions et suppressions.

## Remarque sur le dépôt existant

Le dépôt public vu dans le navigateur peut être une copie plus ancienne avec Vite. Cette mise à jour est basée sur l'archive sans Vite fournie dans la conversation et intègre un `src/api.js` sans import npm. Si tu as fait d'autres changements depuis, fais une comparaison Git avant remplacement.
