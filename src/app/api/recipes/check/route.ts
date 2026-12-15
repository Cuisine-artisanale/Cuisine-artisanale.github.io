import { NextRequest, NextResponse } from 'next/server';
import { getFirebaseAdminAuth } from '@/lib/config/firebase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { checkManualRecipe, type ManualRecipe, type ManualRecipePart } from '@/lib/server/recipe-check';
import { getUnits } from '@/lib/server/units';
import { buildUnitIndex, resolveUnit, type UnitIndex } from '@/lib/utils/units';

const RECIPE_TYPES = ['Entrée', 'Plat', 'Dessert', 'Boisson'];
const MAX_PARTS = 6;
const MAX_INGREDIENTS = 60;
const MAX_STEPS = 40;

function toText(value: unknown, maxLength: number): string {
	return (typeof value === 'string' || typeof value === 'number' ? String(value) : '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function toInt(value: unknown, max: number): number {
	const n = Math.round(Number(value));
	return Number.isFinite(n) && n > 0 ? Math.min(max, n) : 0;
}

function toParts(value: unknown, textLimit: number): ManualRecipePart[] {
	if (!Array.isArray(value)) return [];
	return value.slice(0, MAX_PARTS).map((raw) => {
		const part = (raw ?? {}) as Record<string, unknown>;
		const ingredients = Array.isArray(part.ingredients) ? part.ingredients : [];
		const steps = Array.isArray(part.steps) ? part.steps : [];
		return {
			title: toText(part.title, 60),
			ingredients: ingredients.slice(0, MAX_INGREDIENTS).map((item) => {
				const ingredient = (item ?? {}) as Record<string, unknown>;
				return { name: toText(ingredient.name, textLimit), quantity: toText(ingredient.quantity, 20), unit: toText(ingredient.unit, 30) };
			}).filter((ingredient) => ingredient.name),
			steps: steps.slice(0, MAX_STEPS).map((step) => toText(step, 2000).replace(/^(?:\d+[.)]|[-•*])\s*/, '')).filter(Boolean),
		};
	});
}

/** Rattache chaque unité au catalogue quand elle est reconnue, comme une saisie dans le formulaire. */
function withUnitIds(parts: ManualRecipePart[], index: UnitIndex) {
	return parts.map((part) => ({
		...part,
		ingredients: part.ingredients.map((ingredient) => {
			const unit = resolveUnit(index, null, ingredient.unit);
			return {
				name: ingredient.name.charAt(0).toUpperCase() + ingredient.name.slice(1),
				quantity: ingredient.quantity.replace(/^0$/, ''),
				unit: unit ? unit.abbreviation || unit.name : ingredient.unit,
				...(unit ? { unitId: unit.id } : {}),
			};
		}),
	}));
}

/**
 * Relecture par Claude d'une recette saisie dans le formulaire « Écrire la recette », avant l'envoi
 * en modération : liste d'ingrédients collée d'un bloc séparée, étapes découpées, fautes corrigées.
 * Rien n'est enregistré ; si la relecture est impossible, `recipe` vaut null et le formulaire envoie tel quel.
 *
 * Requiert un ID token Firebase (header Authorization: Bearer <token>).
 * Corps : { title, type, preparationTime, cookingTime, servings, parts: [{ title, ingredients: [{ name, quantity, unit }], steps }] }
 */
export async function POST(request: NextRequest) {
	const authorization = request.headers.get('authorization') || '';
	const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
	if (!token) {
		return NextResponse.json({ success: false, error: 'Authentification requise' }, { status: 401 });
	}

	let uid: string;
	try {
		({ uid } = await getFirebaseAdminAuth().verifyIdToken(token));
	} catch {
		return NextResponse.json({ success: false, error: 'Session invalide, veuillez vous reconnecter' }, { status: 401 });
	}

	// Chaque relecture appelle un service d'IA payant ; au-delà, la recette part sans relecture
	const rateLimit = await checkRateLimit({ action: 'recipe-check', identifier: uid, limit: 20, windowSeconds: 3600 });
	if (!rateLimit.allowed) {
		return NextResponse.json({ success: true, recipe: null, corrections: [], warnings: [] });
	}

	const body = await request.json().catch(() => ({}));
	// Un ingrédient collé d'un bloc peut être long : on garde tout le texte saisi pour la relecture
	const input: ManualRecipe = {
		title: toText(body?.title, 100),
		type: RECIPE_TYPES.includes(body?.type) ? body.type : 'Plat',
		preparationTime: toInt(body?.preparationTime, 1440),
		cookingTime: toInt(body?.cookingTime, 1440),
		servings: toInt(body?.servings, 50),
		parts: toParts(body?.parts, 3000),
	};
	if (input.parts.length === 0) {
		return NextResponse.json({ success: false, error: 'Recette vide' }, { status: 400 });
	}

	const [{ result }, units] = await Promise.all([checkManualRecipe(input), getUnits()]);
	if (!result) {
		return NextResponse.json({ success: true, recipe: null, corrections: [], warnings: [] });
	}

	const parts = toParts(result.parts, 80);
	const countOf = (list: ManualRecipePart[], key: 'ingredients' | 'steps') => list.reduce((total, part) => total + part[key].length, 0);
	// Réponse inutilisable (parties perdues, liste appauvrie) : la saisie est envoyée telle quelle
	if (
		parts.length !== input.parts.length
		|| countOf(parts, 'ingredients') < countOf(input.parts, 'ingredients') / 2
		|| countOf(parts, 'steps') < countOf(input.parts, 'steps') / 2
	) {
		console.warn('Relecture de recette écartée : réponse incomplète');
		return NextResponse.json({ success: true, recipe: null, corrections: [], warnings: [] });
	}

	const notes = (value: unknown, max: number) => (Array.isArray(value) ? value.map((note) => toText(note, 200)).filter(Boolean).slice(0, max) : []);
	const title = toText(result.title, 100);

	return NextResponse.json({
		success: true,
		recipe: {
			title: title.length >= 3 ? title : input.title,
			type: RECIPE_TYPES.includes(result.type) ? result.type : input.type,
			preparationTime: toInt(result.preparationTime, 1440) || input.preparationTime,
			cookingTime: toInt(result.cookingTime, 1440) || input.cookingTime,
			servings: toInt(result.servings, 50) || input.servings || null,
			parts: withUnitIds(parts, buildUnitIndex(units)),
		},
		corrections: notes(result.corrections, 8),
		warnings: notes(result.warnings, 3),
	});
}
