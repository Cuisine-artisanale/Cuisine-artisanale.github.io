import type { Recipe } from '@/types';

/** Mêmes bornes que le choix du nombre de personnes sur la fiche recette */
export const MAX_SERVINGS = 50;
export const MIN_MULTIPLIER = 0.5;
export const MAX_MULTIPLIER = 10;

/** Nombre de personnes indiqué par la recette, ou null (on règle alors un multiplicateur) */
export function baseServingsOf(recipe: Pick<Recipe, 'servings'>): number | null {
	return recipe.servings && recipe.servings > 0 ? recipe.servings : null;
}

/** Portions affichées : celles choisies, sinon celles de la recette (ou ×1) */
export function portionsOf(recipe: Pick<Recipe, 'servings'>, chosen: number | undefined): number {
	return chosen && chosen > 0 ? chosen : baseServingsOf(recipe) ?? 1;
}

/** Facteur à appliquer aux quantités de la recette */
export function portionsFactor(recipe: Pick<Recipe, 'servings'>, chosen: number | undefined): number {
	const base = baseServingsOf(recipe);
	const value = portionsOf(recipe, chosen);
	return base ? value / base : value;
}

/** Portions après un clic sur − (delta -1) ou + (delta 1), dans les bornes de la fiche recette */
export function stepPortions(recipe: Pick<Recipe, 'servings'>, current: number, delta: number): number {
	if (baseServingsOf(recipe)) return Math.min(MAX_SERVINGS, Math.max(1, current + delta));
	return Math.min(MAX_MULTIPLIER, Math.max(MIN_MULTIPLIER, Math.round((current + delta * 0.5) * 2) / 2));
}

/** « 4 personnes » ou « ×1,5 » */
export function portionsLabel(recipe: Pick<Recipe, 'servings'>, value: number): string {
	return baseServingsOf(recipe)
		? `${value} personne${value > 1 ? 's' : ''}`
		: `×${value.toLocaleString('fr-FR')}`;
}
