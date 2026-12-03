/**
 * Types liés à la liste de course et aux recettes à faire
 */

import type { FirestoreDate } from './common.types';


/**
 * Élément de la liste de course
 */
export interface ShoppingListItem {
	id: string;
	name: string;
	quantity?: string;
	unit?: string;
	/** Unité reconnue dans le catalogue (permet d'additionner g et kg, etc.) */
	unitId?: string;
	checked: boolean;
	recipeId?: string; // ID de la recette d'origine (optionnel)
	recipeTitle?: string; // Titre de la recette d'origine (optionnel)
	createdAt: FirestoreDate;
}

/**
 * Liste de course d'un utilisateur
 */
export interface ShoppingList {
	id: string;
	userId: string;
	items: ShoppingListItem[];
	createdAt: FirestoreDate;
	updatedAt: FirestoreDate;
}

/**
 * Recette ajoutée à "à faire"
 */
export interface RecipeToDo {
	id: string;
	userId: string;
	recipeId: string;
	recipeTitle: string;
	recipeImage?: string;
	addedAt: FirestoreDate;
	ingredientsAddedToShoppingList: boolean; // Indique si les ingrédients ont été ajoutés à la liste
}

