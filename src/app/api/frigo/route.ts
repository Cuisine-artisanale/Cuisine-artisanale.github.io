import { NextRequest, NextResponse } from 'next/server';
import { getFridgeSuggestions } from '@/lib/server/collection-suggestions';

/** Au-delà, la saisie n'a plus de sens pour un frigo (et protège le calcul) */
const MAX_INGREDIENTS = 20;
const MAX_LENGTH = 60;

/**
 * Recettes à cuisiner avec ce qu'on a dans le frigo.
 * GET ?i=poireaux&i=crème&i=lardons : un paramètre « i » par ingrédient.
 * Ne lit que des recettes publiques : pas besoin d'être connecté.
 */
export async function GET(request: NextRequest) {
	const ingredients = new URL(request.url).searchParams.getAll('i').map((i) => i.trim()).filter(Boolean);
	if (ingredients.length === 0 || ingredients.length > MAX_INGREDIENTS || ingredients.some((i) => i.length > MAX_LENGTH)) {
		return NextResponse.json({ error: 'Paramètres invalides' }, { status: 400 });
	}

	try {
		return NextResponse.json({ suggestions: await getFridgeSuggestions(ingredients) });
	} catch (error) {
		console.error('Suggestions du frigo indisponibles :', error);
		return NextResponse.json({ error: 'Suggestions indisponibles' }, { status: 500 });
	}
}
