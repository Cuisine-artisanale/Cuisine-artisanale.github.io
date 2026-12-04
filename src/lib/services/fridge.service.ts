import { loadFirestore } from '@/lib/config/firestore-lazy';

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
	await setDoc(ref, { ingredients, updatedAt: serverTimestamp() });
};
