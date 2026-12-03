/**
 * Types liés aux collections personnelles de recettes
 */

import type { FirestoreDate } from './common.types';

/** Nombre maximum de recettes dans une collection (aussi vérifié par les règles Firestore) */
export const COLLECTION_MAX_RECIPES = 50;

/** Longueur maximum du nom d'une collection (aussi vérifiée par les règles Firestore) */
export const COLLECTION_NAME_MAX = 60;

/** Jours du planning de la semaine d'une collection, dans l'ordre (indice stocké dans `plan`) */
export const WEEK_DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;

/**
 * Collection par défaut « À faire » : identifiant fixe, alimentée par le bouton « À faire »
 * des fiches recettes. Ni renommable ni supprimable depuis le site.
 */
export const TODO_COLLECTION_ID = 'a-faire';
export const TODO_COLLECTION_NAME = 'À faire';

/**
 * Collection de recettes d'un utilisateur (ex. « Semaine du 7 décembre »),
 * stockée dans users/{uid}/collections/{id}
 */
export interface RecipeCollection {
	id: string;
	name: string;
	/** Recettes publiques (collection "recipes"), dans l'ordre d'ajout */
	recipeIds: string[];
	/**
	 * Portions choisies par recette : nombre de personnes si la recette en indique un,
	 * sinon multiplicateur des quantités (comme sur la fiche). Absente : quantités d'origine.
	 */
	portions?: Record<string, number>;
	/** Jour prévu par recette : indice dans WEEK_DAYS (0 = lundi). Absent : pas encore prévu. */
	plan?: Record<string, number>;
	createdAt: FirestoreDate;
	updatedAt: FirestoreDate;
}
