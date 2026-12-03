import type { FirestoreDate } from '@/types';

/**
 * Convertit une date lue dans Firestore (Timestamp, Date ou chaîne ISO) en Date JavaScript.
 * Renvoie undefined si la valeur est absente, illisible ou encore un serverTimestamp() non résolu.
 */
export function toJsDate(value: FirestoreDate | null | undefined): Date | undefined {
	if (!value) return undefined;
	if (value instanceof Date) return value;
	if (typeof value === 'string') {
		const parsed = new Date(value);
		return Number.isNaN(parsed.getTime()) ? undefined : parsed;
	}
	if ('toDate' in value && typeof value.toDate === 'function') return value.toDate();
	return undefined;
}
