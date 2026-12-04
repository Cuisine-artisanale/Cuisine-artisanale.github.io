---
name: avant-push
description: Vérifications à faire avant d'annoncer une tâche terminée, avant un commit et surtout avant un push sur main de Cuisine Artisanale (un push sur main = mise en production sur Vercel). À utiliser aussi quand l'utilisateur demande « on peut pousser ? », « c'est prêt ? » ou de commiter.
---

# Avant de commiter / pousser — Cuisine Artisanale

Un push sur `main` déclenche la mise en prod Vercel, et le build Vercel échoue sur la moindre erreur TypeScript ou ESLint.

## 1. Contrôles obligatoires

Lancer les trois, dans cet ordre :

```bash
npm run typecheck
npx eslint .
npm test
```

- `npm test` lance les tests de `tests/` (fusion de la liste de course, frigo, portions, rayons) avec le lanceur intégré à Node 24, sans dépendance. Quand on change un de ces utilitaires de `src/lib/utils`, ajouter le cas correspondant dans `tests/utils/`.
- Attendu : **0 erreur**. Les warnings existent déjà (environ 139) : ne pas en ajouter de nouveaux dans les fichiers touchés, ne pas corriger ceux des autres fichiers sans qu'on le demande.
- Si une commande échoue, corriger puis relancer. Ne jamais annoncer « c'est fait » avec une erreur restante : la montrer.

## 2. Fichiers à surveiller dans le diff

Lancer `git status` et `git diff --stat`, puis :

- `package-lock.json` modifié alors qu'aucune dépendance n'a été ajoutée ? **Le restaurer** (`git checkout -- package-lock.json`). Le npm Windows retire les entrées optionnelles `@emnapi/*`, ce qui casse `npm ci` sur Vercel.
- Jamais de `.env*`, `serviceAccountKey.json` ou autre secret dans le commit.
- `docs/` est ignoré par git : normal qu'il n'apparaisse pas.

## 3. Ordre de déploiement quand il y a plus que du code

Si `firestore.rules`, `storage.rules`, `firestore.indexes.json` ou le catalogue d'unités ont changé, le dire à l'utilisateur et rappeler l'ordre :

1. Déployer les règles / index Firebase.
2. `npm run seed:units` si le catalogue d'unités a changé.
3. Seulement ensuite, pousser sur `main`.

Ne pas lancer ces déploiements soi-même : c'est à l'utilisateur de le faire.

## 4. Commit

- Seulement si l'utilisateur le demande.
- Message en français, une ligne courte qui décrit le résultat pour l'utilisateur du site (comme l'historique : « Page de validation des recettes en liste et détail »).
- Ne jamais pousser sans accord explicite.
