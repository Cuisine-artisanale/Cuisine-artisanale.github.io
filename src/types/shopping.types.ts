/**
 * Types liés à la liste de course
 */

import type { FirestoreDate } from './common.types';
import type { AisleId } from '@/lib/utils/aisles';


/** Recette dont vient un article de la liste de course */
export interface ShoppingItemRecipe {
	id: string;
	title: string;
}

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
	recipeId?: string; // ID de la première recette d'origine (optionnel)
	recipeTitle?: string; // Titre de la première recette d'origine (optionnel)
	/** Toutes les recettes d'origine d'une ligne fusionnée (absent sur les anciennes lignes) */
	recipes?: ShoppingItemRecipe[];
	/** Rayon choisi par l'utilisateur ; sinon celui du catalogue ou déduit du nom */
	aisle?: AisleId;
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
