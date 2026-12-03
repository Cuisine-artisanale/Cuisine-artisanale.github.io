import { unstable_cache } from 'next/cache';
import { getFirebaseAdminDb } from '@/lib/config/firebase-admin';
import { RECIPE_LISTS_TAG, toCard, type RecipeCardData } from '@/lib/server/listings';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';
import type { Ingredient } from '@/types/recipe.types';

/** Recette proposée pour compléter une collection, ou pour cuisiner ce qu'on a dans le frigo */
export interface CollectionSuggestion extends RecipeCardData {
	/** Ingrédients déjà présents dans la collection (noms tels qu'écrits dans la recette proposée) */
	sharedIngredients: string[];
	/** Ingrédients à acheter en plus (hors sel, poivre, eau et huiles) */
	missingIngredients: string[];
	/** Nombre d'ingrédients à acheter en plus */
	missingCount: number;
	/** Frigo seulement : ingrédients à acheter avec leurs quantités, pour la liste de course */
	missingItems?: ShoppingIngredient[];
}

/** Ingrédient tel qu'ajouté à la liste de course */
export type ShoppingIngredient = Pick<Ingredient, 'name' | 'quantity' | 'unit' | 'unitId'>;

interface IngredientEntry {
	key: string;
	name: string;
	/** Chaque mention dans la recette (un ingrédient peut revenir dans plusieurs parties) */
	items: ShoppingIngredient[];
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
				if (!key || PANTRY_KEYS.has(key)) continue;
				const item: ShoppingIngredient = { name };
				if (typeof ing.quantity === 'string' && ing.quantity.trim()) item.quantity = ing.quantity.trim();
				if (typeof ing.unit === 'string' && ing.unit.trim()) item.unit = ing.unit.trim();
				if (typeof ing.unitId === 'string' && ing.unitId) item.unitId = ing.unitId;
				const entry = byKey.get(key);
				if (entry) entry.items.push(item);
				else byKey.set(key, { key, name, items: [item] });
			}
		}
		return { ...toCard(d.id, data), ingredients: [...byKey.values()] };
	});
}

const getRecipesWithIngredients = unstable_cache(
	fetchRecipesWithIngredients,
	// v2 : quantités jointes ; nouvelle clé pour ne pas relire l'ancien cache après déploiement
	['recipes-with-ingredients-v2'],
	{ revalidate: 600, tags: [RECIPE_LISTS_TAG] }
);

interface RankOptions {
	/** L'ingrédient fait-il partie de ce qu'on a déjà ? */
	has: (ing: IngredientEntry) => boolean;
	/** Recettes à ne pas proposer */
	exclude?: Set<string>;
	minShared: number;
	count: number;
	/** Joindre les ingrédients à acheter avec leurs quantités */
	withMissingItems?: boolean;
}

/**
 * Classe les recettes selon la part de leurs ingrédients qu'on a déjà, puis le nombre
 * d'ingrédients en commun, puis le peu d'achats restants.
 */
function rankRecipes(
	recipes: RecipeWithIngredients[],
	{ has, exclude, minShared, count, withMissingItems }: RankOptions
): CollectionSuggestion[] {
	return recipes
		.filter((recipe) => !exclude?.has(recipe.recetteId) && recipe.ingredients.length > 0)
		.map((recipe) => {
			const shared = recipe.ingredients.filter(has);
			const missing = recipe.ingredients.filter((ing) => !has(ing));
			return { recipe, shared, missing, coverage: shared.length / recipe.ingredients.length };
		})
		.filter((s) => s.shared.length >= minShared)
		.sort((a, b) => b.coverage - a.coverage || b.shared.length - a.shared.length || a.missing.length - b.missing.length)
		.slice(0, count)
		.map(({ recipe, shared, missing }) => {
			const card: RecipeCardData & { ingredients?: IngredientEntry[] } = { ...recipe };
			delete card.ingredients;
			return {
				...card,
				sharedIngredients: shared.map((ing) => ing.name),
				missingIngredients: missing.map((ing) => ing.name),
				missingCount: missing.length,
				...(withMissingItems ? { missingItems: missing.flatMap((ing) => ing.items) } : {})
			};
		});
}

/**
 * Recettes qui réutilisent le plus les ingrédients d'une collection : on garde celles qui
 * partagent au moins 2 ingrédients (1 si la collection est petite).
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

	return rankRecipes(recipes, {
		has: (ing) => collectionKeys.has(ing.key),
		exclude: inCollection,
		minShared: collectionKeys.size < 6 ? 1 : 2,
		count: SUGGESTION_COUNT
	});
}

/** Nombre de recettes proposées pour un frigo */
const FRIDGE_SUGGESTION_COUNT = 12;

/**
 * Un ingrédient saisi correspond-il à celui d'une recette ? Même clé de nom, ou l'un contient
 * l'autre à partir de 4 lettres (« crème » ↔ « Crème fraîche », « œufs » ↔ « Jaunes d'œufs »).
 */
function fridgeMatches(fridgeKey: string, recipeKey: string): boolean {
	if (fridgeKey === recipeKey) return true;
	return (fridgeKey.length >= 4 && recipeKey.includes(fridgeKey)) || (recipeKey.length >= 4 && fridgeKey.includes(recipeKey));
}

/**
 * « Avec ce que j'ai dans le frigo » : recettes qui utilisent le plus les ingrédients saisis.
 * Sel, poivre, eau et huiles sont supposés toujours là.
 */
export async function getFridgeSuggestions(ingredients: string[]): Promise<CollectionSuggestion[]> {
	const fridgeKeys = [...new Set(ingredients.map(ingredientNameKey).filter((key) => key && !PANTRY_KEYS.has(key)))];
	if (fridgeKeys.length === 0) return [];

	const recipes = await getRecipesWithIngredients();
	return rankRecipes(recipes, {
		has: (ing) => fridgeKeys.some((key) => fridgeMatches(key, ing.key)),
		minShared: Math.min(2, fridgeKeys.length),
		count: FRIDGE_SUGGESTION_COUNT,
		withMissingItems: true
	});
}

/** Noms d'ingrédients utilisés dans les recettes du site, pour l'aide à la saisie du frigo */
export async function getKnownIngredientNames(): Promise<string[]> {
	const recipes = await getRecipesWithIngredients();
	const byKey = new Map<string, string>();
	for (const recipe of recipes) {
		for (const ing of recipe.ingredients) {
			if (!byKey.has(ing.key)) byKey.set(ing.key, ing.name);
		}
	}
	return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'fr'));
}
