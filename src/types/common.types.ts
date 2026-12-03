/**
 * Types communs utilisés dans l'application
 */

import type { FieldValue } from 'firebase/firestore';

/**
 * Date d'un document Firestore. Selon l'endroit, c'est un Timestamp lu tel quel (avec toDate()),
 * une Date déjà convertie, une chaîne ISO (données passées du serveur au client)
 * ou un serverTimestamp() au moment de l'écriture.
 */
export type FirestoreDate = Date | string | { toDate(): Date } | FieldValue;

export interface Unit {
	id: string;
	name: string;
	abbreviation: string;
	isActive?: boolean;
}

export interface Department {
	nom: string;
	code: string;
}

export interface Like {
	id: string;
	userId: string;
	userName?: string;
	recetteId: string;
	createdAt?: FirestoreDate;
}

export interface CookieChoice {
	id: string;
	timestamp: Date;
	choice: 'accept' | 'reject';
}

export interface BreadcrumbItem {
	label: string;
	url?: string;
}

