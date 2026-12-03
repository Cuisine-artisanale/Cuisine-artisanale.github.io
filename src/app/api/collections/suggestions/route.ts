import { NextRequest, NextResponse } from 'next/server';
import { getCollectionSuggestions } from '@/lib/server/collection-suggestions';
import { COLLECTION_MAX_RECIPES } from '@/types/collection.types';

const RECIPE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Recettes à proposer pour compléter une collection (celles qui réutilisent ses ingrédients).
 * GET ?ids=<id1>,<id2>… : identifiants des recettes publiques de la collection.
 * Ne lit que des recettes publiques : pas besoin d'être connecté.
 */
export async function GET(request: NextRequest) {
	const raw = new URL(request.url).searchParams.get('ids') || '';
	const ids = [...new Set(raw.split(',').map((id) => id.trim()).filter(Boolean))];
	if (ids.length === 0 || ids.length > COLLECTION_MAX_RECIPES || !ids.every((id) => RECIPE_ID.test(id))) {
		return NextResponse.json({ error: 'Paramètres invalides' }, { status: 400 });
	}

	try {
		return NextResponse.json({ suggestions: await getCollectionSuggestions(ids) });
	} catch (error) {
		console.error('Suggestions de collection indisponibles :', error);
		return NextResponse.json({ error: 'Suggestions indisponibles' }, { status: 500 });
	}
}
