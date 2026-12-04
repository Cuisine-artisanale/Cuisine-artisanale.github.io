import { ingredientNameKey } from '@/lib/utils/ingredient-name';

/** Frigo retenu sur l'appareil (localStorage), aussi lu hors de la page /frigo */
export const FRIDGE_STORAGE_KEY = 'cuisine-artisanale:frigo';
/** Nombre d'ingrédients que peut contenir le frigo (même limite dans firestore.rules) */
export const FRIDGE_MAX_INGREDIENTS = 20;
/** Longueur maximale d'un nom d'ingrédient du frigo */
export const FRIDGE_MAX_LENGTH = 60;

/** Nom d'ingrédient tel que rangé au frigo : espaces simplifiés, longueur limitée */
export function cleanFridgeName(raw: string): string {
	return raw.trim().replace(/\s+/g, ' ').slice(0, FRIDGE_MAX_LENGTH);
}

/** Réunit deux frigos sans doublon (« Œufs » = « oeuf »), dans la limite de FRIDGE_MAX_INGREDIENTS */
export function mergeFridges(first: string[], second: string[]): string[] {
	const merged: string[] = [];
	const keys = new Set<string>();
	for (const raw of [...first, ...second]) {
		const name = cleanFridgeName(raw);
		const key = ingredientNameKey(name);
		if (!key || keys.has(key) || merged.length >= FRIDGE_MAX_INGREDIENTS) continue;
		keys.add(key);
		merged.push(name);
	}
	return merged;
}

/**
 * Un ingrédient du frigo correspond-il à celui d'une recette ? Même clé de nom, ou l'un contient
 * l'autre à partir de 4 lettres (« crème » ↔ « Crème fraîche », « œufs » ↔ « Jaunes d'œufs »).
 * Les deux arguments sont des clés (ingredientNameKey).
 */
export function fridgeKeyMatches(fridgeKey: string, recipeKey: string): boolean {
	const a = withoutInnerPlural(fridgeKey);
	const b = withoutInnerPlural(recipeKey);
	if (a === b) return true;
	return (a.length >= 4 && contains(b, a)) || (b.length >= 4 && contains(a, b));
}

/** « pommesdeterre » = « pommedeterre » : pluriel du premier mot d'un nom composé ignoré */
function withoutInnerPlural(key: string): string {
	return key.replace(/s(?=d(?:e|[aeiouy]))/g, '');
}

/**
 * Produits tirés d'un ingrédient, qui ne s'achètent pas avec lui : « bouillon de bœuf », « fond de veau »,
 * « fumet de poisson », « sauce tomate »… (clé du début du nom, liaison « de », « au »… comprise).
 */
const DERIVED_PREFIX = /^(?:bouillon|fond|fumet|sauce|concentre|sirop|extrait|arome|liqueur)(?:de|d|du|des|a|au|aux)?$/;

/**
 * `part` est-il dans `whole`, sans désigner autre chose ? « pomme » n'est pas dans « pomme de terre »,
 * ni « lait » dans « lait de coco » : un nom suivi de « de… » est un autre ingrédient. « bœuf » n'est pas
 * non plus dans « bouillon de bœuf » : un produit tiré de l'ingrédient (DERIVED_PREFIX) est un autre achat.
 * Les clés n'ont plus d'espaces : moins de 3 lettres avant ou après, ce n'est pas un autre mot mais
 * un autre nom (« œuf » dans « bœuf », « poire » dans « poireau »).
 */
function contains(whole: string, part: string): boolean {
	const at = whole.indexOf(part);
	if (at === -1) return false;
	const before = whole.slice(0, at);
	const after = whole.slice(at + part.length);
	if ((before && before.length < 3) || (after && after.length < 3)) return false;
	if (at === 0 && /^d(?:e|[aeiouy])/.test(after)) return false;
	if (at > 0 && DERIVED_PREFIX.test(before)) return false;
	return true;
}

/** Ingrédients du frigo utilisés par une recette (d'après les noms de ses ingrédients) */
export function fridgeItemsUsedBy(fridge: string[], recipeIngredients: string[]): string[] {
	const recipeKeys = recipeIngredients.map(ingredientNameKey).filter(Boolean);
	return fridge.filter((name) => {
		const key = ingredientNameKey(name);
		return Boolean(key) && recipeKeys.some((recipeKey) => fridgeKeyMatches(key, recipeKey));
	});
}

/** Le frigo contient-il cet ingrédient (même clé de nom) ? */
export function fridgeHas(fridge: string[], name: string): boolean {
	const key = ingredientNameKey(name);
	return fridge.some((i) => ingredientNameKey(i) === key);
}

/** Ingrédient du frigo qui couvre cet ingrédient de recette (« Œufs » pour « Jaunes d'œufs »), sinon undefined */
export function fridgeItemFor(fridge: string[], recipeIngredient: string): string | undefined {
	const recipeKey = ingredientNameKey(recipeIngredient);
	if (!recipeKey) return undefined;
	return fridge.find((name) => {
		const key = ingredientNameKey(name);
		return Boolean(key) && fridgeKeyMatches(key, recipeKey);
	});
}

/**
 * Ingrédients du placard, supposés toujours là : presque toutes les recettes en ont,
 * ils feraient passer n'importe quelle recette pour « faisable avec le frigo ».
 */
export const PANTRY_KEYS = new Set([
	'sel', 'poivre', 'selfin', 'grossel', 'fleurdesel', 'poivrenoir', 'selpoivre', 'seletpoivre',
	'eau', 'huile', 'huiledolive', 'huilevegetale', 'huiledetournesol'
].map(ingredientNameKey));

export function isPantryIngredient(name: string): boolean {
	return PANTRY_KEYS.has(ingredientNameKey(name));
}
