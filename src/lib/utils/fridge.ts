import { ingredientNameKey } from '@/lib/utils/ingredient-name';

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

/** Le frigo contient-il cet ingrédient (même clé de nom) ? */
export function fridgeHas(fridge: string[], name: string): boolean {
	const key = ingredientNameKey(name);
	return fridge.some((i) => ingredientNameKey(i) === key);
}
