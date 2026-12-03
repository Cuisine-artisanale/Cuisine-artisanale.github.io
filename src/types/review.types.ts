/**
 * Types liés aux reviews/avis
 */

import type { FirestoreDate } from './common.types';

import { Timestamp } from 'firebase/firestore';

export interface Review {
	id: string;
	userId: string;
	userName?: string;
	recipeId: string;
	rating: number;
	comment: string;
	createdAt: FirestoreDate;
}

export interface ReviewData {
	userId: string;
	userName?: string;
	recipeId: string;
	rating: number;
	comment: string;
	createdAt?: Date | Timestamp;
}

