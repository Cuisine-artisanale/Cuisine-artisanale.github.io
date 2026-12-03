import { db } from '@/lib/config/firebase';
import {
	addDoc,
	arrayRemove,
	arrayUnion,
	collection,
	deleteDoc,
	deleteField,
	doc,
	getDoc,
	getDocs,
	orderBy,
	query,
	serverTimestamp,
	setDoc,
	updateDoc,
	type FieldValue
} from 'firebase/firestore';
import {
	COLLECTION_NAME_MAX,
	TODO_COLLECTION_ID,
	TODO_COLLECTION_NAME,
	type RecipeCollection
} from '@/types/collection.types';

const collectionsRef = (userId: string) => collection(db, 'users', userId, 'collections');

/** « À faire » pas encore créée (aucune recette ajoutée) : affichée vide */
const emptyTodoCollection = (): RecipeCollection => ({
	id: TODO_COLLECTION_ID,
	name: TODO_COLLECTION_NAME,
	recipeIds: [],
	createdAt: new Date(),
	updatedAt: new Date()
});

export const isTodoCollection = (collectionId: string): boolean => collectionId === TODO_COLLECTION_ID;

/** Nom nettoyé (espaces en trop retirés, longueur limitée) */
export function cleanCollectionName(name: string): string {
	return name.trim().replace(/\s+/g, ' ').slice(0, COLLECTION_NAME_MAX);
}

/** Collections de l'utilisateur : « À faire » d'abord, puis la plus récemment modifiée */
export const getUserCollections = async (userId: string): Promise<RecipeCollection[]> => {
	const snapshot = await getDocs(query(collectionsRef(userId), orderBy('updatedAt', 'desc')));
	const all = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as RecipeCollection);
	const todo = all.find((c) => isTodoCollection(c.id)) || emptyTodoCollection();
	return [todo, ...all.filter((c) => !isTodoCollection(c.id))];
};

export const getCollection = async (userId: string, collectionId: string): Promise<RecipeCollection | null> => {
	const snapshot = await getDoc(doc(collectionsRef(userId), collectionId));
	if (snapshot.exists()) return { id: snapshot.id, ...snapshot.data() } as RecipeCollection;
	return isTodoCollection(collectionId) ? emptyTodoCollection() : null;
};

/** Crée une collection, éventuellement avec une première recette ; renvoie son identifiant */
export const createCollection = async (userId: string, name: string, recipeIds: string[] = []): Promise<string> => {
	const ref = await addDoc(collectionsRef(userId), {
		name: cleanCollectionName(name),
		recipeIds,
		createdAt: serverTimestamp(),
		updatedAt: serverTimestamp()
	});
	return ref.id;
};

export const renameCollection = async (userId: string, collectionId: string, name: string): Promise<void> => {
	if (isTodoCollection(collectionId)) throw new Error('La collection « À faire » ne se renomme pas');
	await updateDoc(doc(collectionsRef(userId), collectionId), {
		name: cleanCollectionName(name),
		updatedAt: serverTimestamp()
	});
};

export const deleteCollection = async (userId: string, collectionId: string): Promise<void> => {
	if (isTodoCollection(collectionId)) throw new Error('La collection « À faire » ne se supprime pas');
	await deleteDoc(doc(collectionsRef(userId), collectionId));
};

/** Ajoute ou retire une recette d'une collection (« À faire » est créée au premier ajout) */
export const setRecipeInCollection = async (
	userId: string,
	collectionId: string,
	recipeId: string,
	inside: boolean
): Promise<void> => {
	const ref = doc(collectionsRef(userId), collectionId);
	if (inside && isTodoCollection(collectionId) && !(await getDoc(ref)).exists()) {
		await setDoc(ref, {
			name: TODO_COLLECTION_NAME,
			recipeIds: [recipeId],
			createdAt: serverTimestamp(),
			updatedAt: serverTimestamp()
		});
		return;
	}
	await updateDoc(ref, {
		recipeIds: inside ? arrayUnion(recipeId) : arrayRemove(recipeId),
		// Une recette retirée perd aussi ses portions et son jour prévus
		...(inside ? {} : { [`portions.${recipeId}`]: deleteField(), [`plan.${recipeId}`]: deleteField() }),
		updatedAt: serverTimestamp()
	});
};

/**
 * Enregistre les portions choisies pour une ou plusieurs recettes de la collection
 * (null : retour aux quantités d'origine de la recette).
 */
export const setRecipePortions = async (
	userId: string,
	collectionId: string,
	portions: Record<string, number | null>
): Promise<void> => {
	const changes: Record<string, FieldValue | number> = { updatedAt: serverTimestamp() };
	for (const [recipeId, value] of Object.entries(portions)) {
		changes[`portions.${recipeId}`] = value === null ? deleteField() : value;
	}
	await updateDoc(doc(collectionsRef(userId), collectionId), changes);
};

/** Prévoit une recette de la collection pour un jour (indice dans WEEK_DAYS), ou la retire du planning (null) */
export const setRecipeDay = async (
	userId: string,
	collectionId: string,
	recipeId: string,
	day: number | null
): Promise<void> => {
	await updateDoc(doc(collectionsRef(userId), collectionId), {
		[`plan.${recipeId}`]: day === null ? deleteField() : day,
		updatedAt: serverTimestamp()
	});
};

/** La recette est-elle dans la collection ? (false si la collection n'existe pas) */
export const isRecipeInCollection = async (userId: string, collectionId: string, recipeId: string): Promise<boolean> => {
	const snapshot = await getDoc(doc(collectionsRef(userId), collectionId));
	const ids = snapshot.exists() ? snapshot.data().recipeIds : null;
	return Array.isArray(ids) && ids.includes(recipeId);
};
