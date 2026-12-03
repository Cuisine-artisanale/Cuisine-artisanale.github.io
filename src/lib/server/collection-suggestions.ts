import { unstable_cache } from 'next/cache';
import { getFirebaseAdminDb } from '@/lib/config/firebase-admin';
import { RECIPE_LISTS_TAG, toCard, type RecipeCardData } from '@/lib/server/listings';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';

/** Recette proposée pour compléter une collection */
export interface CollectionSuggestion extends RecipeCardData {
	/** Ingrédients déjà présents dans la collection (noms tels qu'écrits dans la recette proposée) */
	sharedIngredients: string[];
	/** Nombre d'ingrédients à acheter en plus */
	missingCount: number;
}

interface IngredientEntry {
	key: string;
	name: string;
}

interface RecipeWithIngredients extends RecipeCardData {
	ingredients: IngredientEntry[];
}

/**
 * Ingrédients du placard, ignorés dans le calcul : presque toutes les recettes en ont,
 * ils feraient passer n'importe quelle recette pour « proche ».
 */
const PANTRY_KEYS = new Set([
	'sel', 'poivre', 'selfin', 'grossel', 'fleurdesel', 'poivrenoir', 'selpoivre', 'seletpoivre',
	'eau', 'huile', 'huiledolive', 'huilevegetale', 'huiledetournesol'
].map(ingredientNameKey));

/** Nombre de suggestions renvoyées */
const SUGGESTION_COUNT = 6;

/** Toutes les recettes avec leurs ingrédients hors placard (lu une fois toutes les 10 min au plus). */
async function fetchRecipesWithIngredients(): Promise<RecipeWithIngredients[]> {
	const snapshot = await getFirebaseAdminDb()
		.collection('recipes')
		.select('title', 'type', 'position', 'images', 'url', 'cookingTime', 'preparationTime',
			'likesCount', 'ratingCount', 'ratingAverage', 'viewsCount', 'recipeParts')
		.get();

	return snapshot.docs.map((d) => {
		const data = d.data();
		const byKey = new Map<string, IngredientEntry>();
		for (const part of Array.isArray(data.recipeParts) ? data.recipeParts : []) {
			for (const ing of Array.isArray(part?.ingredients) ? part.ingredients : []) {
				const name = typeof ing?.name === 'string' ? ing.name.trim() : '';
				const key = ingredientNameKey(name);
				if (key && !PANTRY_KEYS.has(key) && !byKey.has(key)) byKey.set(key, { key, name });
			}
		}
		return { ...toCard(d.id, data), ingredients: [...byKey.values()] };
	});
}

const getRecipesWithIngredients = unstable_cache(
	fetchRecipesWithIngredients,
	['recipes-with-ingredients'],
	{ revalidate: 600, tags: [RECIPE_LISTS_TAG] }
);

/**
 * Recettes qui réutilisent le plus les ingrédients d'une collection : on garde celles qui
 * partagent au moins 2 ingrédients (1 si la collection est petite), classées par part
 * de leurs ingrédients déjà présents, puis par nombre d'ingrédients partagés.
 */
export async function getCollectionSuggestions(recipeIds: string[]): Promise<CollectionSuggestion[]> {
	const recipes = await getRecipesWithIngredients();
	const inCollection = new Set(recipeIds);
	const collectionKeys = new Set<string>();
	for (const recipe of recipes) {
		if (inCollection.has(recipe.recetteId)) {
			for (const ing of recipe.ingredients) collectionKeys.add(ing.key);
		}
	}
	if (collectionKeys.size === 0) return [];

	const minShared = collectionKeys.size < 6 ? 1 : 2;

	return recipes
		.filter((recipe) => !inCollection.has(recipe.recetteId) && recipe.ingredients.length > 0)
		.map((recipe) => {
			const shared = recipe.ingredients.filter((ing) => collectionKeys.has(ing.key));
			return {
				recipe,
				shared,
				missingCount: recipe.ingredients.length - shared.length,
				coverage: shared.length / recipe.ingredients.length
			};
		})
		.filter((s) => s.shared.length >= minShared)
		.sort((a, b) => b.coverage - a.coverage || b.shared.length - a.shared.length || a.missingCount - b.missingCount)
		.slice(0, SUGGESTION_COUNT)
		.map(({ recipe, shared, missingCount }) => {
			const card: RecipeCardData & { ingredients?: IngredientEntry[] } = { ...recipe };
			delete card.ingredients;
			return { ...card, sharedIngredients: shared.map((ing) => ing.name), missingCount };
		});
}
