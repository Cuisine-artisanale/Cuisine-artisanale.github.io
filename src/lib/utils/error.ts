/**
 * Lecture sûre d'une erreur attrapée par `catch (error)`, dont le type est `unknown`.
 * Marche avec les Error, les FirebaseError (qui ont un `code`) et les objets d'erreur bruts.
 */
function readField(error: unknown, field: 'message' | 'code'): string {
	if (typeof error !== 'object' || error === null || !(field in error)) {
		return '';
	}
	const value = (error as Record<string, unknown>)[field];
	return typeof value === 'string' ? value : '';
}

/** Message de l'erreur, ou '' s'il n'y en a pas : `getErrorMessage(error) || 'Message par défaut'`. */
export function getErrorMessage(error: unknown): string {
	return readField(error, 'message');
}

/** Code d'une erreur Firebase (`auth/user-not-found`…), ou '' s'il n'y en a pas. */
export function getErrorCode(error: unknown): string {
	return readField(error, 'code');
}
