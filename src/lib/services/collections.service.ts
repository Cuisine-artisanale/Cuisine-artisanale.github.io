import { db } from '@/lib/config/firebase';
import {
	addDoc,
	arrayRemove,
	arrayUnion,
	collection,
	deleteDoc,
	doc,
	getDoc,
	getDocs,
	orderBy,
	query,
	serverTimestamp,
	updateDoc
} from 'firebase/firestore';
import { COLLECTION_NAME_MAX, type RecipeCollection } from '@/types/collection.types';

const collectionsRef = (userId: string) => collection(db, 'users', userId, 'collections');

/** Nom nettoyé (espaces en trop retirés, longueur limitée) */
export function cleanCollectionName(name: string): string {
	return name.trim().replace(/\s+/g, ' ').slice(0, COLLECTION_NAME_MAX);
}

/** Collections de l'utilisateur, la plus récemment modifiée en premier */
export const getUserCollections = async (userId: string): Promise<RecipeCollection[]> => {
	const snapshot = await getDocs(query(collectionsRef(userId), orderBy('updatedAt', 'desc')));
	return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as RecipeCollection);
};

export const getCollection = async (userId: string, collectionId: string): Promise<RecipeCollection | null> => {
	const snapshot = await getDoc(doc(collectionsRef(userId), collectionId));
	return snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as RecipeCollection) : null;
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
	await updateDoc(doc(collectionsRef(userId), collectionId), {
		name: cleanCollectionName(name),
		updatedAt: serverTimestamp()
	});
};

export const deleteCollection = async (userId: string, collectionId: string): Promise<void> => {
	await deleteDoc(doc(collectionsRef(userId), collectionId));
};

/** Ajoute ou retire une recette d'une collection */
export const setRecipeInCollection = async (
	userId: string,
	collectionId: string,
	recipeId: string,
	inside: boolean
): Promise<void> => {
	await updateDoc(doc(collectionsRef(userId), collectionId), {
		recipeIds: inside ? arrayUnion(recipeId) : arrayRemove(recipeId),
		updatedAt: serverTimestamp()
	});
};
