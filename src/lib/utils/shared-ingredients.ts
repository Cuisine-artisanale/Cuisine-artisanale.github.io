import { ingredientNameKey } from '@/lib/utils/ingredient-name';
import { scaleQuantity } from '@/lib/utils/quantity';
import { addAmounts, type UnitIndex } from '@/lib/utils/units';
import type { Recipe } from '@/types';

export interface SharedIngredient {
	/** Nom affiché (celui de la première recette qui l'utilise) */
	name: string;
	/** Titres des recettes qui l'utilisent, dans l'ordre de la collection */
	recipeTitles: string[];
	/** Quantité totale, quand toutes les quantités s'additionnent (500 g + 1 kg = 1,5 kg) */
	total: { quantity: string; unit: string; unitId?: string } | null;
}

export interface IngredientOverview {
	/** Ingrédients utilisés par au moins deux recettes, les plus partagés en premier */
	shared: SharedIngredient[];
	/** Nombre d'ingrédients différents dans toute la collection */
	distinctCount: number;
}

/**
 * Ingrédients communs aux recettes d'une collection. Deux ingrédients sont « les mêmes »
 * s'ils ont la même clé de nom (« Œufs » = « oeuf ») : l'identifiant n'est pas fiable
 * pour les ingrédients absents du catalogue.
 * `factorOf` : facteur des portions choisies pour chaque recette (1 par défaut).
 */
export function getIngredientOverview<R extends Pick<Recipe, 'title' | 'recipeParts'>>(
	recipes: R[],
	index: UnitIndex,
	factorOf: (recipe: R) => number = () => 1
): IngredientOverview {
	const byKey = new Map<string, SharedIngredient & { summable: boolean }>();

	for (const recipe of recipes) {
		const factor = factorOf(recipe);
		const seenInRecipe = new Set<string>();
		for (const part of recipe.recipeParts || []) {
			for (const ing of part.ingredients || []) {
				const key = ingredientNameKey(ing.name);
				if (!key) continue;
				const quantity = ing.quantity ? scaleQuantity(ing.quantity, factor) : ing.quantity;
				const amount = { quantity, unit: ing.unit, unitId: ing.unitId };
				const entry = byKey.get(key);

				if (!entry) {
					byKey.set(key, {
						name: ing.name.trim(),
						recipeTitles: [recipe.title],
						total: quantity ? { quantity, unit: ing.unit || '', ...(ing.unitId ? { unitId: ing.unitId } : {}) } : null,
						summable: Boolean(quantity)
					});
				} else {
					if (!seenInRecipe.has(key)) entry.recipeTitles.push(recipe.title);
					if (entry.summable && entry.total && quantity) {
						const sum = addAmounts(entry.total, amount, index);
						if (sum) {
							entry.total = sum;
						} else {
							entry.summable = false;
							entry.total = null;
						}
					} else {
						entry.summable = false;
						entry.total = null;
					}
				}
				seenInRecipe.add(key);
			}
		}
	}

	const shared = [...byKey.values()]
		.filter((e) => e.recipeTitles.length > 1)
		.sort((a, b) => b.recipeTitles.length - a.recipeTitles.length || a.name.localeCompare(b.name, 'fr'))
		.map(({ name, recipeTitles, total }) => ({ name, recipeTitles, total }));

	return { shared, distinctCount: byKey.size };
}
