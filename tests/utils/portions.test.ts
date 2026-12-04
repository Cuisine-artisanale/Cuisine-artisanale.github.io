import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portionsFactor, portionsLabel, stepPortions } from '@/lib/utils/portions';
import { getIngredientOverview } from '@/lib/utils/shared-ingredients';
import { buildUnitIndex, formatAmount, mergeUnits } from '@/lib/utils/units';
import type { Recipe } from '@/types';

const index = buildUnitIndex(mergeUnits([]));
const six = { servings: 6 };
const none = {};

test('facteur de portions', () => {
	assert.equal(portionsFactor(six, 2), 2 / 6);
	assert.equal(portionsFactor(six, undefined), 1);
	assert.equal(portionsFactor(none, 1.5), 1.5);
});

test('pas de portions et libellés', () => {
	assert.equal(stepPortions(six, 6, 1), 7);
	assert.equal(stepPortions(six, 1, -1), 1);
	assert.equal(stepPortions(none, 1, 1), 1.5);
	assert.equal(stepPortions(none, 0.5, -1), 0.5);
	assert.deepEqual([portionsLabel(six, 2), portionsLabel(none, 1.5)], ['2 personnes', '×1,5']);
});

test('ingrédients partagés : totaux ajustés aux portions', () => {
	const recipe = (id: string, servings: number, ingredients: [string, string, string][]) => ({
		id, title: id, servings,
		recipeParts: [{ title: id, steps: [], ingredients: ingredients.map(([name, quantity, unitId], i) => ({ id: String(i), name, quantity, unitId, unit: unitId })) }],
	}) as unknown as Recipe;
	const recipes = [
		recipe('Gratin', 6, [['Crème fraîche', '300', 'g'], ['Poireaux', '6', '']]),
		recipe('Quiche', 4, [['Crème fraîche', '200', 'g'], ['poireau', '2', '']]),
	];
	const totals = (overview: ReturnType<typeof getIngredientOverview>) => overview.shared.map((s) =>
		// total null : quantités impossibles à additionner
		`${s.name} ${s.total ? formatAmount(s.total.quantity, index, { unitId: s.total.unitId, unit: s.total.unit }).text : '?'}`);

	assert.deepEqual(totals(getIngredientOverview(recipes, index, (r) => portionsFactor(r as Recipe, 2))), ['Crème fraîche 200 g', 'Poireaux 3']);
	assert.deepEqual(totals(getIngredientOverview(recipes, index)), ['Crème fraîche 500 g', 'Poireaux 8']);
});
