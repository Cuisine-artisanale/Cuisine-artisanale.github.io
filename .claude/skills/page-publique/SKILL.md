---
name: page-publique
description: Règles pour créer ou modifier une page ou un composant vu par les visiteurs de Cuisine Artisanale (tout ce qui est sous src/app hors admin-panel, et src/components). À utiliser dès qu'on ajoute une route, touche aux metadata/SEO, charge des données Firestore côté client, ajoute un script tiers ou affiche des quantités d'ingrédients.
---

# Page ou composant public — Cuisine Artisanale

Le budget JS « First Load » et le SEO sont déjà optimisés : chaque règle ci-dessous protège l'un des deux.

## SEO d'une page (`src/app/**/page.tsx`)

- `title` **sans** « | Cuisine Artisanale » : le `template` de `src/app/layout.tsx` l'ajoute déjà.
- Une `description` propre à la page et un `alternates.canonical` avec le chemin de la page.
- Un seul `<h1>` par page.

```tsx
export const metadata: Metadata = {
	title: 'Recettes de saison',
	description: 'Les recettes du moment, choisies selon les produits de saison.',
	alternates: { canonical: '/recettes/saison' },
};
```

Page dynamique : même chose dans `generateMetadata`, avec le canonical construit à partir du slug.

## Firestore côté visiteur

- Jamais d'`import { ... } from 'firebase/firestore'` en haut d'un composant vu par un visiteur anonyme (layout, accueil, liste, fiche recette).
- Passer par `loadFirestore()` (`src/lib/config/firestore-lazy.ts`), au moment où la donnée est nécessaire :

```ts
const { db, doc, getDoc } = await loadFirestore();
const snap = await getDoc(doc(db, 'recipes', id));
```

- L'import statique reste permis dans `src/app/admin-panel` et dans les pages réservées aux comptes connectés.

## Imports

- Pas de fichier `index.ts` « barrel » dans `components/` ou `hooks/` : importer par le chemin complet (`@/components/layout/Breadcrumb/Breadcrumb`).

## Scripts tiers et popups

- Tout script tiers (pub, analytics, embed) passe par `ThirdPartyScripts` : il ne se charge qu'après consentement.
- Popups, bannières et widgets non essentiels : via `DeferredWidgets`, pas dans le rendu initial.

## Quantités et unités

- Toujours afficher une quantité avec `formatAmount` (`src/lib/utils/units.ts`) et appliquer le facteur de portions de `src/lib/utils/quantity.ts`. Jamais de `toFixed` ou de concaténation d'unité à la main.

## Avant de dire « c'est fait »

Vérifier chaque point ci-dessus sur les fichiers touchés, puis suivre le skill `avant-push`.
