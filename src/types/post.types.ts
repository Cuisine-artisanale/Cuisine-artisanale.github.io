/**
 * Types liés aux posts/actualités
 */

import type { FirestoreDate } from './common.types';

export interface Post {
	id: string;
	title: string;
	content: string;
	createdAt: FirestoreDate;
	userName: string;
	userId?: string;
	likes?: string[];
	visible?: boolean;
	fromRequest?: boolean;
}

export interface PostData {
	title: string;
	content: string;
	userName: string;
	userId?: string;
	createdAt?: FirestoreDate;
	visible?: boolean;
}

