import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildUnitIndex, DEFAULT_UNITS } from '@/lib/utils/units';
import { parseIngredientLine, splitPastedIngredients } from '@/lib/utils/ingredient-paste';

const index = buildUnitIndex(DEFAULT_UNITS);
const simple = (text: string) => splitPastedIngredients(text, index)?.map(({ name, quantity, unit }) => [quantity, unit, name]);

test('liste collée sur une ligne, séparée par des tirets', () => {
	assert.deepEqual(simple('450 g de viande hachée – 340 g de farfalle (pâtes « papillon ») – 475 ml de bouillon de bœuf – 1 petit oignon haché'), [
		['450', 'g', 'Viande hachée'],
		['340', 'g', 'Farfalle (pâtes « papillon »)'],
		['475', 'ml', 'Bouillon de bœuf'],
		['1', '', 'Petit oignon haché'],
	]);
});

test('une ligne par ingrédient, avec puces et intitulé', () => {
	assert.deepEqual(simple("Ingrédients :\n– 2 gousses d’ail hachées\n- 1 cuillère à café de paprika\n• ½ cuillère à café de poivre noir\n– Persil frais ciselé (facultatif)"), [
		['2', 'gousse', 'Ail hachées'],
		['1', 'c. à c.', 'Paprika'],
		['1/2', 'c. à c.', 'Poivre noir'],
		['', '', 'Persil frais ciselé (facultatif)'],
	]);
});

test('un seul ingrédient : pas de découpage', () => {
	assert.equal(splitPastedIngredients('Sel, poivre', index), null);
	// Un tiret isolé fait partie du nom ; il faut au moins trois morceaux sur une même ligne
	assert.equal(splitPastedIngredients('Pâte brisée - pur beurre', index), null);
});

test('ligne sans unité reconnue : le mot reste dans le nom', () => {
	assert.deepEqual(parseIngredientLine('3 œufs', index), { name: 'Œufs', quantity: '3', unit: '' });
	assert.deepEqual(parseIngredientLine('1,5 kg de pommes de terre', index), { name: 'Pommes de terre', quantity: '1,5', unit: 'kg', unitId: 'kg' });
});
