import { loadFirestore } from '@/lib/config/firestore-lazy';
import { FRIDGE_MAX_INGREDIENTS, FRIDGE_STORAGE_KEY, fridgeHas, mergeFridges } from '@/lib/utils/fridge';

/**
 * Frigo de la page /frigo enregistré sur le compte : users/{uid}/fridge/current.
 * Firestore est chargé à la demande (page publique).
 */
const fridgeRef = async (userId: string) => {
	const firestore = await loadFirestore();
	return { ...firestore, ref: firestore.doc(firestore.db, 'users', userId, 'fridge', 'current') };
};

/** Ingrédients du frigo du compte, ou null s'il n'a jamais été enregistré */
export const getAccountFridge = async (userId: string): Promise<string[] | null> => {
	const { getDoc, ref } = await fridgeRef(userId);
	const snap = await getDoc(ref);
	if (!snap.exists()) return null;
	const ingredients = snap.data().ingredients;
	return Array.isArray(ingredients) ? ingredients.filter((i): i is string => typeof i === 'string') : [];
};

export const saveAccountFridge = async (userId: string, ingredients: string[]): Promise<void> => {
	const { setDoc, serverTimestamp, ref } = await fridgeRef(userId);
	await setDoc(ref, { ingredients: ingredients.slice(0, FRIDGE_MAX_INGREDIENTS), updatedAt: serverTimestamp() });
};

/**
 * Range des ingrédients au frigo du compte (courses rapportées). Renvoie ceux qui y sont désormais
 * (ajoutés ou déjà présents) et ceux restés dehors parce que le frigo est plein.
 */
export const addToAccountFridge = async (
	userId: string,
	names: string[]
): Promise<{ stored: string[]; added: number; full: string[] }> => {
	const current = (await getAccountFridge(userId)) ?? [];
	const next = mergeFridges(current, names);
	if (next.length !== current.length) await saveAccountFridge(userId, next);
	const stored = names.filter((name) => fridgeHas(next, name));
	return {
		stored,
		added: next.length - current.length,
		full: names.filter((name) => !fridgeHas(next, name))
	};
};

/** Frigo à prendre en compte : celui du compte, sinon celui retenu sur l'appareil (page /frigo) */
export const getCurrentFridge = async (userId: string): Promise<string[]> => {
	const account = await getAccountFridge(userId);
	if (account) return account;
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(FRIDGE_STORAGE_KEY) || '[]');
		return Array.isArray(saved) ? saved.filter((i): i is string => typeof i === 'string') : [];
	} catch {
		return [];
	}
};
