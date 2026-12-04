import { loadFirestore } from '@/lib/config/firestore-lazy';
import { isAisleId, type AisleId } from '@/lib/utils/aisles';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';

/**
 * Rayons choisis par l'utilisateur sur sa liste de course, retenus par ingrédient :
 * users/{uid}/shopping/aisles, champ byKey (clé de nom → rayon).
 * Un ingrédient rajouté plus tard retrouve le rayon choisi.
 */

/** Nombre de choix retenus (même limite dans firestore.rules) */
export const AISLE_CHOICES_MAX = 500;

const choicesRef = async (userId: string) => {
	const firestore = await loadFirestore();
	return { ...firestore, ref: firestore.doc(firestore.db, 'users', userId, 'shopping', 'aisles') };
};

export const getAisleChoices = async (userId: string): Promise<Map<string, AisleId>> => {
	const { getDoc, ref } = await choicesRef(userId);
	const snap = await getDoc(ref);
	const byKey: unknown = snap.exists() ? snap.data().byKey : undefined;
	const choices = new Map<string, AisleId>();
	if (byKey && typeof byKey === 'object') {
		for (const [key, aisle] of Object.entries(byKey)) {
			if (isAisleId(aisle)) choices.set(key, aisle);
		}
	}
	return choices;
};

/** Retient le rayon d'un ingrédient ; null l'oublie (retour au rayon automatique) */
export const setAisleChoice = async (userId: string, name: string, aisle: AisleId | null): Promise<void> => {
	const key = ingredientNameKey(name);
	if (!key) return;
	const { setDoc, deleteField, serverTimestamp, ref } = await choicesRef(userId);
	await setDoc(ref, { byKey: { [key]: aisle ?? deleteField() }, updatedAt: serverTimestamp() }, { merge: true });
};
