# ChassePhoto v4 — catégories et sujets réordonnables

## Installation (dans cet ordre)

1. Sauvegarder le projet et la base Supabase. **Ne pas rejouer 001 à 004.**
2. Dans Supabase → SQL Editor, exécuter `supabase/migrations/005_reorder.sql` **une fois**.
3. Dans GitHub, remplacer `src/main.js`, `src/api.js`, `src/style.css` ; ajouter `005_reorder.sql` au dépôt. Ne pas remplacer `src/config.js` (vos clés publiques). Aucun fichier Vite/npm requis.
4. Recharger `https://arthurnowa.github.io/ChassePhoto/` (rafraîchissement forcé si besoin).
5. Tester avec une partie de brouillon : créer une catégorie, changer son emoji, créer deux sujets puis réordonner catégories et sujets, rafraîchir la page pour vérifier que l'ordre persiste.

## Utilisation
- La création d'une catégorie ne demande plus de numéro d'ordre. Elle est ajoutée à la fin.
- Cliquer sur l'emoji ouvre le sélecteur. Cliquer sur un emoji le remplace dans le formulaire ; valider ensuite avec **Ajouter / Enregistrer la catégorie**. Le catalogue est chargé depuis un CDN, Internet nécessaire au premier chargement.
- Cliquer sur le nom d'une catégorie affiche son contenu dans « Sujets et barèmes ».
- Maintenir la poignée ☰ puis déplacer une ligne à la souris ou au doigt. L'ordre est sauvegardé immédiatement dans Supabase.
- Les sujets se réordonnent au sein de leur propre catégorie. Pour les changer de catégorie, utiliser « Modifier ».

## Sécurité / compatibilité
- La migration ajoute deux fonctions SQL transactionnelles et vérifie le rôle admin et les listes complètes avant de modifier les positions.
- Les parties existantes, photos, scores et barèmes sont conservés.
- Les photos et votes ne sont pas modifiés par le tri.
- Si l'ordre ne se sauvegarde pas, vérifier la migration SQL et les permissions `EXECUTE` des fonctions.
- Aucun script de compilation.

## Limites
- Le glisser-déposer utilise les Pointer Events des navigateurs modernes, avec poignées pour mobile et PC ; tester sur votre modèle de téléphone.
- Le catalogue d'emojis dépend d'un service CDN externe. Il n'est pas garanti hors connexion.
