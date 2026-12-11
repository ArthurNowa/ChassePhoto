# Installation — catégories personnalisées (v3)

Cette mise à jour est prévue pour **ChassePhoto admin v2** et les correctifs de GRANT appliqués depuis.

## Ordre obligatoire

1. Fais une sauvegarde de la base Supabase.
2. Dans **Supabase → SQL Editor**, exécute **uniquement** `supabase/migrations/004_categories_personnalisees.sql`. Ne rejoue ni 001 ni 002.
3. Vérifie la présence de `public.categories` (Table Editor). Les anciennes parties ayant des sujets possèdent désormais les catégories correspondantes. Les parties neuves n'en auront aucune.
4. Sur GitHub, remplace `src/main.js` et `src/api.js` par les fichiers fournis, et ajoute la migration au dépôt. **Conserve ton `src/config.js`** : il contient tes paramètres de connexion.
5. Recharge l'application. Dans une partie admin, ouvre **Administration → Catégories**, crée une catégorie, puis un sujet.

## Fonctionnement

- Chaque catégorie appartient à une partie ; une nouvelle partie n'en crée aucune.
- L'administrateur peut créer, renommer, modifier l'emoji/l'ordre et supprimer une catégorie vide.
- Les sujets sont reliés à la catégorie par une clé stable ; renommer une catégorie ne modifie ni les photos ni les scores.
- Supprimer une catégorie contenant des sujets est interdit par la base. Pour la retirer, déplacer ses sujets vers une autre catégorie (ou supprimer les sujets sans photos).
- Les anciennes parties conservent leurs catégories existantes et leurs sujets.
- L'import CSV accepte `category` avec **le nom exact de la catégorie** ou sa clé technique ; colonnes `category;title;points;description`. Les catégories doivent être créées avant l'import.
- Les comptes membres ne peuvent pas modifier les catégories d'autrui : droits RLS et GRANT SQL.

## Vérifications conseillées

1. Crée une **nouvelle partie** : aucune catégorie ne doit apparaître.
2. Crée `Architecture` avec emoji 🏛️, puis `Animaux` avec 🐾.
3. Ajoute un sujet dans `Architecture` puis renomme-la `Bâtiments` : le sujet doit rester attaché.
4. Essaie de supprimer `Bâtiments` : l'application doit refuser tant qu'elle contient le sujet.
5. Ouvre la même partie avec un compte joueur : lecture et photos autorisées selon les règles du concours, pas d'administration.

## Limites

Le mode démo garde ses catégories d'exemple. Le site GitHub Pages reste en HTML/CSS/JS sans Vite. La base réelle n'a pas été testée automatiquement ; vérifier avec deux comptes avant le concours.
