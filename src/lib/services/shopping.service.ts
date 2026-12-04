import { db } from "@/lib/config/firebase";
import { loadUnits } from "@/lib/services/units.service";
import { buildUnitIndex } from "@/lib/utils/units";
import { itemRecipes, mergeShoppingItems } from "@/lib/utils/shopping-merge";
import {
	doc,
	getDoc,
	setDoc,
	collection,
	query,
	where,
	getDocs,
	serverTimestamp,
	updateDoc
} from "firebase/firestore";
import type { ShoppingList, ShoppingListItem } from "@/types/shopping.types";
import type { Ingredient } from "@/types/recipe.types";

/**
 * Récupère ou crée la liste de course d'un utilisateur
 */
export const getOrCreateShoppingList = async (userId: string): Promise<ShoppingList> => {
	try {
		const shoppingListsRef = collection(db, "shoppingLists");
		const q = query(
			shoppingListsRef,
			where("userId", "==", userId)
		);
		const querySnapshot = await getDocs(q);

		if (!querySnapshot.empty) {
			const doc = querySnapshot.docs[0];
			return {
				id: doc.id,
				...doc.data()
			} as ShoppingList;
		}

		// Hors ligne, un résultat vide vient du cache de l'appareil : la liste existe peut-être
		// sur le serveur, en créer une seconde ferait un doublon à la reconnexion
		if (querySnapshot.metadata.fromCache) {
			throw new Error("Liste de course indisponible hors ligne");
		}

		// Créer une nouvelle liste de course
		const newListRef = doc(collection(db, "shoppingLists"));
		const newListData: Omit<ShoppingList, "id"> = {
			userId,
			items: [],
			createdAt: serverTimestamp(),
			updatedAt: serverTimestamp()
		};

		await setDoc(newListRef, newListData);
		return {
			id: newListRef.id,
			...newListData
		} as ShoppingList;
	} catch (error) {
		console.error("Error getting or creating shopping list:", error);
		throw error;
	}
};

/**
 * Recettes dont des articles sont encore à acheter (non cochés) sur la liste de course :
 * leurs ingrédients y ont déjà été ajoutés.
 */
export const getRecipeIdsOnShoppingList = async (userId: string): Promise<Set<string>> => {
	const shoppingList = await getOrCreateShoppingList(userId);
	return new Set(
		(shoppingList.items || [])
			.filter((item) => !item.checked)
			.flatMap((item) => itemRecipes(item).map((recipe) => recipe.id))
	);
};

/**
 * Ajoute des ingrédients à la liste de course
 */
export const addIngredientsToShoppingList = async (
	userId: string,
	ingredients: Pick<Ingredient, 'name' | 'quantity' | 'unit' | 'unitId'>[],
	recipeId?: string,
	recipeTitle?: string
): Promise<void> => {
	try {
		const shoppingList = await getOrCreateShoppingList(userId);

		// Convertir les ingrédients en items de liste de course
		// Note: on utilise new Date() au lieu de serverTimestamp() car Firebase ne supporte pas serverTimestamp() dans les tableaux
		const newItems: ShoppingListItem[] = ingredients.map(ingredient => ({
			id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
			name: ingredient.name,
			quantity: ingredient.quantity,
			unit: ingredient.unit,
			...(ingredient.unitId ? { unitId: ingredient.unitId } : {}),
			checked: false,
			recipeId,
			recipeTitle,
			...(recipeId ? { recipes: [{ id: recipeId, title: recipeTitle || '' }] } : {}),
			createdAt: new Date()
		}));

		// Fusionner avec les items existants (même ingrédient : quantités additionnées, pas de doublon)
		const mergedItems = mergeShoppingItems(shoppingList.items || [], newItems, buildUnitIndex(await loadUnits()));

		// Mettre à jour la liste de course
		const shoppingListRef = doc(db, "shoppingLists", shoppingList.id);
		await updateDoc(shoppingListRef, {
			items: mergedItems,
			updatedAt: serverTimestamp()
		});

		// Note: On ne stocke plus le statut "ingredientsAddedToShoppingList"
		// car on utilise maintenant un simple tableau d'IDs dans users
		// Si besoin, on pourrait ajouter un champ séparé ou une autre structure
	} catch (error) {
		console.error("Error adding ingredients to shopping list:", error);
		throw error;
	}
};

/**
 * Ajoute un item manuel à la liste de course
 */
export const addShoppingListItem = async (
	userId: string,
	item: ShoppingListItem
): Promise<void> => {
	try {
		const shoppingList = await getOrCreateShoppingList(userId);
		const shoppingListRef = doc(db, "shoppingLists", shoppingList.id);

		const updatedItems = [...(shoppingList.items || []), item];

		await updateDoc(shoppingListRef, {
			items: updatedItems,
			updatedAt: serverTimestamp()
		});
	} catch (error) {
		console.error("Error adding shopping list item:", error);
		throw error;
	}
};

/**
 * Met à jour un item de la liste de course
 */
export const updateShoppingListItem = async (
	shoppingListId: string,
	itemId: string,
	updates: Partial<ShoppingListItem>
): Promise<void> => {
	try {
		const shoppingListRef = doc(db, "shoppingLists", shoppingListId);
		const shoppingListSnap = await getDoc(shoppingListRef);

		if (!shoppingListSnap.exists()) {
			throw new Error("Shopping list not found");
		}

		const shoppingList = shoppingListSnap.data() as ShoppingList;
		const updatedItems = shoppingList.items.map(item =>
			// Une valeur undefined retire le champ (Firestore refuse undefined)
			item.id === itemId ? withoutUndefined({ ...item, ...updates }) : item
		);

		await updateDoc(shoppingListRef, {
			items: updatedItems,
			updatedAt: serverTimestamp()
		});
	} catch (error) {
		console.error("Error updating shopping list item:", error);
		throw error;
	}
};

/**
 * Supprime un item de la liste de course
 */
export const removeShoppingListItem = async (
	shoppingListId: string,
	itemId: string
): Promise<void> => {
	try {
		const shoppingListRef = doc(db, "shoppingLists", shoppingListId);
		const shoppingListSnap = await getDoc(shoppingListRef);

		if (!shoppingListSnap.exists()) {
			throw new Error("Shopping list not found");
		}

		const shoppingList = shoppingListSnap.data() as ShoppingList;
		const updatedItems = shoppingList.items.filter(item => item.id !== itemId);

		await updateDoc(shoppingListRef, {
			items: updatedItems,
			updatedAt: serverTimestamp()
		});
	} catch (error) {
		console.error("Error removing shopping list item:", error);
		throw error;
	}
};

/**
 * Retire plusieurs items de la liste de course (ex. courses rangées au frigo)
 */
export const removeShoppingListItems = async (
	shoppingListId: string,
	itemIds: string[]
): Promise<void> => {
	const shoppingListRef = doc(db, "shoppingLists", shoppingListId);
	const shoppingListSnap = await getDoc(shoppingListRef);
	if (!shoppingListSnap.exists()) {
		throw new Error("Shopping list not found");
	}

	const ids = new Set(itemIds);
	const shoppingList = shoppingListSnap.data() as ShoppingList;
	await updateDoc(shoppingListRef, {
		items: shoppingList.items.filter(item => !ids.has(item.id)),
		updatedAt: serverTimestamp()
	});
};

/**
 * Vide la liste de course
 */
export const clearShoppingList = async (shoppingListId: string): Promise<void> => {
	try {
		const shoppingListRef = doc(db, "shoppingLists", shoppingListId);
		await updateDoc(shoppingListRef, {
			items: [],
			updatedAt: serverTimestamp()
		});
	} catch (error) {
		console.error("Error clearing shopping list:", error);
		throw error;
	}
};


function withoutUndefined<T extends object>(value: T): T {
	return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
