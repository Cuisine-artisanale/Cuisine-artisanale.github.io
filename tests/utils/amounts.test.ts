import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildUnitIndex, formatAmount, mergeUnits } from '@/lib/utils/units';

const index = buildUnitIndex(mergeUnits([]));
const text = (quantity: string, unitId: string, factor: number) => formatAmount(quantity, index, { unitId, unit: unitId, factor }).text;

test('ce qui se compte est arrondi quand les portions changent', () => {
	// Crêpes : 4 œufs pour 6
	assert.deepEqual([7, 10, 12].map((n) => text('4', 'piece', n / 6)), ['5 pièces', '7 pièces', '8 pièces']);
	assert.equal(text('4', '', 10 / 6), '7');
	assert.equal(text('1', 'pincee', 10 / 6), '1,5 pincée');
	assert.equal(text('3', 'gousse', 1.5), '5 gousses');
});

test('petites quantités : moitié, puis quart au minimum', () => {
	assert.equal(text('1', 'piece', 0.5), '0,5 pièce');
	assert.equal(text('1', 'piece', 4 / 3), '1,5 pièce');
	assert.equal(text('1', 'piece', 1 / 6), '0,25 pièce');
});

test('fourchettes', () => {
	assert.equal(text('2-3', 'gousse', 2), '4-6 gousses');
	assert.equal(text('2-3', 'gousse', 0.8), '1,5-2 gousses');
	assert.equal(text('4-5', 'piece', 0.5), '2-3 pièces');
	assert.equal(text('5-6', 'piece', 0.5), '3 pièces');
});

test('masses, volumes et cuillères gardent leur précision', () => {
	assert.equal(text('250', 'g', 10 / 6), '415 g');
	assert.equal(text('50', 'cl', 2), '1 l');
	assert.equal(formatAmount('1', index, { unit: 'c. à s.', factor: 1.25 }).quantity, '1,25');
});

test("sans changement de portions, la saisie d'origine est conservée", () => {
	assert.equal(text('1/3', 'piece', 1), '1/3 pièce');
	assert.equal(text('2,75', 'piece', 1), '2,75 pièces');
});
