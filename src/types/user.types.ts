/**
 * Types liés aux utilisateurs
 */

import type { FirestoreDate } from './common.types';

export interface RecipeToDoItem {
	recipeId: string;
	addedAt: FirestoreDate;
}

export interface User {
	id: string;
	email: string;
	displayName?: string;
	photoURL?: string;
	role?: 'user' | 'admin';
	createdAt?: FirestoreDate;
	emailVerified?: boolean;
	recipesToDo?: RecipeToDoItem[]; // Array d'objets avec recipeId et addedAt
}

export interface UserData {
	email: string;
	displayName?: string;
	photoURL?: string;
	role?: 'user' | 'admin';
	createdAt?: Date;
	emailVerified?: boolean;
}

export interface UserStats {
	recipesCount: number;
	favoritesCount: number;
	postsCount: number;
	likesCount: number;
}

