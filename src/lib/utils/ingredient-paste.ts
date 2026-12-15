/**
 * Liste d'ingrédients collée d'un bloc dans un seul champ « Ingrédient »
 * (« – 450 g de viande hachée – 340 g de farfalle… », une ligne par ingrédient, puces…) :
 * découpée en lignes, avec la quantité et l'unité quand elles sont en tête.
 */
import { resolveUnit, type UnitIndex } from '@/lib/utils/units';

export interface PastedIngredient {
	name: string;
	quantity: string;
	unit: string;
	unitId?: string;
}

const MAX_NAME_LENGTH = 80;
const FRACTIONS: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
// Quantité en tête : 450, 1,5, 1/2, 2-3, ½, 1 ½
const QUANTITY = /^((?:\d+(?:[.,]\d+)?(?:\s*[-/]\s*\d+(?:[.,]\d+)?)?(?:\s*[½¼¾⅓⅔])?)|[½¼¾⅓⅔])\s*/;

/** Sépare le texte en morceaux : lignes, puces ou tirets entre espaces, points-virgules. */
function splitSegments(text: string): string[] {
	return text
		.replace(/\r/g, '')
		.split(/\n|;|\s+[–—•·]\s+|\s+-\s+|^[–—•·*-]\s*/m)
		.map((segment) => segment.replace(/^\s*(?:[–—•·*-]|\d+[.)])\s*/, '').trim())
		// Intitulés de rubrique (« Ingrédients : », « Pour la pâte : ») ignorés
		.filter((segment) => segment && !/:$/.test(segment));
}

/** Lit « 450 g de viande hachée » : quantité, unité du catalogue si reconnue, puis le nom. */
export function parseIngredientLine(line: string, unitIndex: UnitIndex): PastedIngredient {
	let rest = line.trim();
	let quantity = '';
	const match = rest.match(QUANTITY);
	if (match) {
		quantity = match[1].replace(/\s+/g, ' ').replace(/[½¼¾⅓⅔]/g, (char) => FRACTIONS[char]).replace(/(\d) (\d\/\d)/, '$1 $2');
		rest = rest.slice(match[0].length);
	}

	let unit = '';
	let unitId: string | undefined;
	if (quantity) {
		const words = rest.split(/\s+/);
		// Unité la plus longue d'abord (« cuillère à café » avant « cuillère »)
		for (let count = Math.min(4, words.length - 1); count >= 1; count -= 1) {
			const found = resolveUnit(unitIndex, null, words.slice(0, count).join(' '));
			if (found) {
				unit = found.abbreviation || found.name;
				unitId = found.id;
				rest = words.slice(count).join(' ');
				break;
			}
		}
	}

	const name = rest.replace(/^(?:de\s+la\s+|de\s+l['’]\s*|de\s+|du\s+|des\s+|d['’]\s*)/i, '').trim().slice(0, MAX_NAME_LENGTH);
	return {
		name: name ? name.charAt(0).toLocaleUpperCase('fr-FR') + name.slice(1) : '',
		quantity,
		unit,
		...(unitId ? { unitId } : {}),
	};
}

/** Lignes d'ingrédients tirées d'un collage, ou null si le texte ne contient qu'un seul ingrédient. */
export function splitPastedIngredients(text: string, unitIndex: UnitIndex): PastedIngredient[] | null {
	const segments = splitSegments(text);
	// Sur une seule ligne, un tiret isolé peut faire partie du nom (« Pâte brisée - pur beurre »)
	const minimum = /[\n;]/.test(text.trim()) ? 2 : 3;
	if (segments.length < minimum) return null;
	return segments.map((segment) => parseIngredientLine(segment, unitIndex)).filter((ingredient) => ingredient.name);
}
