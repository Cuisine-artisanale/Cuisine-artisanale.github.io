/**
 * Types liés aux collections personnelles de recettes
 */

import type { FirestoreDate } from './common.types';

/** Nombre maximum de recettes dans une collection (aussi vérifié par les règles Firestore) */
export const COLLECTION_MAX_RECIPES = 50;

/** Longueur maximum du nom d'une collection (aussi vérifiée par les règles Firestore) */
export const COLLECTION_NAME_MAX = 60;

/**
 * Collection de recettes d'un utilisateur (ex. « Semaine du 7 décembre »),
 * stockée dans users/{uid}/collections/{id}
 */
export interface RecipeCollection {
	id: string;
	name: string;
	/** Recettes publiques (collection "recipes"), dans l'ordre d'ajout */
	recipeIds: string[];
	createdAt: FirestoreDate;
	updatedAt: FirestoreDate;
}
