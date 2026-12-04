import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemRecipes, mergeShoppingItems } from '@/lib/utils/shopping-merge';
import { buildUnitIndex, mergeUnits } from '@/lib/utils/units';
import type { ShoppingListItem } from '@/types/shopping.types';

const index = buildUnitIndex(mergeUnits([]));
let nextId = 0;

function item(name: string, quantity?: string, unitId?: string, options: { checked?: boolean; recipe?: string; legacy?: boolean } = {}): ShoppingListItem {
	const { checked = false, recipe, legacy = false } = options;
	return {
		id: String(nextId++), name, checked, createdAt: new Date(),
		...(quantity ? { quantity } : {}),
		...(unitId ? { unit: unitId, unitId } : {}),
		...(recipe ? { recipeId: recipe, recipeTitle: recipe.toUpperCase() } : {}),
		...(recipe && !legacy ? { recipes: [{ id: recipe, title: recipe.toUpperCase() }] } : {}),
	};
}

const show = (items: ShoppingListItem[]) =>
	items.map((i) => `${i.name}${i.quantity ? ` ${i.quantity}${i.unit ? ` ${i.unit}` : ''}` : ''}${i.checked ? ' [coché]' : ''}`);
const recipeIds = (items: ShoppingListItem[]) => [...new Set(items.flatMap((i) => itemRecipes(i).map((r) => r.id)))];

test('quantités additionnées pour un même ingrédient', () => {
	const cases: [string, ShoppingListItem[], ShoppingListItem[], string[]][] = [
		['Œufs = oeuf', [item('Œufs', '2')], [item('oeuf', '3')], ['Œufs 5']],
		['g + kg', [item('Crème fraîche', '200', 'g')], [item('creme fraiche', '0.3', 'kg')], ['Crème fraîche 500 g']],
		['sans quantité déjà là', [item('Sel')], [item('sel')], ['Sel']],
		['nouveau sans quantité, existant avec', [item('Poivre', '1', 'g')], [item('poivre')], ['Poivre 1 g']],
		['existant sans quantité reçoit la quantité', [item('Beurre')], [item('beurre', '50', 'g')], ['Beurre 50 g']],
		['incompatible puis compatible', [item('Ail', '2'), item('Ail', '10', 'g')], [item('ail', '5', 'g')], ['Ail 2', 'Ail 15 g']],
		['coché : nouvelle ligne', [item('Lait', '1', 'l', { checked: true })], [item('lait', '1', 'l')], ['Lait 1 l [coché]', 'lait 1 l']],
		['deux fois dans le même ajout', [], [item('Poireaux', '2'), item('poireau', '3')], ['Poireaux 5']],
	];
	for (const [label, items, added, expected] of cases) {
		assert.deepEqual(show(mergeShoppingItems(items, added, index)), expected, label);
	}
});

test('une ligne fusionnée garde toutes ses recettes', () => {
	let list = mergeShoppingItems([item('Farine', '250', 'g', { recipe: 'a' })], [item('farine', '200', 'g', { recipe: 'b' }), item('Sucre', '50', 'g', { recipe: 'b' })], index);
	assert.deepEqual(recipeIds(list), ['a', 'b']);
	assert.equal(list[0].quantity, '450');

	list = mergeShoppingItems([item('Beurre', '50', 'g', { recipe: 'a', legacy: true })], [item('beurre', '20', 'g', { recipe: 'b' })], index);
	assert.deepEqual(list[0].recipes, [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }]);
	assert.equal(list[0].recipeId, 'a');

	list = mergeShoppingItems([item('Sel', undefined, undefined, { recipe: 'a' })], [item('sel', undefined, undefined, { recipe: 'b' })], index);
	assert.deepEqual(recipeIds(list), ['a', 'b']);

	list = mergeShoppingItems([item('Ail', '1', undefined, { recipe: 'a' })], [item('ail', '2', undefined, { recipe: 'a' })], index);
	assert.equal(list[0].recipes?.length, 1);

	list = mergeShoppingItems([item('Lait', '1', 'l')], [item('lait', '1', 'l', { recipe: 'b' })], index);
	assert.equal(list[0].recipeId, 'b');
});

test('pas de recette inventée ni de champ undefined (Firestore les refuse)', () => {
	const [line] = mergeShoppingItems([item('Lait', '1', 'l')], [item('lait', '1', 'l')], index);
	assert.equal('recipes' in line, false);
	assert.equal('recipeId' in line, false);
	assert.equal(Object.values(line).some((v) => v === undefined), false);
});

test('une ligne à part du même ingrédient reprend son rayon', () => {
	const list = mergeShoppingItems([{ ...item('Ail', '2'), aisle: 'epices' }], [item('ail', '5', 'g')], index);
	assert.equal(list.length, 2);
	assert.equal(list[1].aisle, 'epices');
});
