import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fridgeHas, fridgeItemFor, fridgeItemsUsedBy, isPantryIngredient, mergeFridges } from '@/lib/utils/fridge';

test('mergeFridges : sans doublon ni pluriel, espaces nettoyés', () => {
	assert.deepEqual(mergeFridges(['Œufs', 'Poireaux'], ['oeuf', 'poireau', 'Farine']), ['Œufs', 'Poireaux', 'Farine']);
	assert.deepEqual(mergeFridges([], ['  Crème   fraîche ']), ['Crème fraîche']);
	assert.deepEqual(mergeFridges([], ['', '   ']), []);
});

test('mergeFridges : 20 ingrédients au plus', () => {
	const full = Array.from({ length: 19 }, (_, i) => `Ingrédient ${i}`);
	const merged = mergeFridges(full, ['Lait', 'Beurre']);
	assert.equal(merged.length, 20);
	assert.equal(fridgeHas(merged, 'Lait'), true);
	assert.equal(fridgeHas(merged, 'Beurre'), false);
});

test('fridgeItemsUsedBy : ingrédients du frigo utilisés par une recette', () => {
	const fridge = ['Poireaux', 'Crème', 'Lardons', 'Œufs', 'Farine'];
	assert.deepEqual(fridgeItemsUsedBy(fridge, ['Poireau', 'Crème fraîche épaisse', 'Lardons fumés']), ['Poireaux', 'Crème', 'Lardons']);
	assert.deepEqual(fridgeItemsUsedBy(fridge, ["Jaunes d'oeufs"]), ['Œufs']);
	assert.deepEqual(fridgeItemsUsedBy(fridge, ['Sucre']), []);
});

test('fridgeItemFor : article du frigo qui couvre un ingrédient', () => {
	const fridge = ['Œufs', 'Crème', 'Ail'];
	assert.equal(fridgeItemFor(fridge, "Jaunes d'œufs"), 'Œufs');
	assert.equal(fridgeItemFor(fridge, 'Crème fraîche'), 'Crème');
	assert.equal(fridgeItemFor(fridge, 'Ail'), 'Ail');
	// Moins de 4 lettres : pas de correspondance partielle (« ail » n'est pas dans « Caille »)
	assert.equal(fridgeItemFor(fridge, 'Caille'), undefined);
	assert.equal(fridgeItemFor([], 'Ail'), undefined);
});

test('isPantryIngredient : sel, poivre, eau et huiles toujours au placard', () => {
	assert.deepEqual(['Sel', 'Poivre noir', "Huile d'olive", 'Eau', 'Fleur de sel'].map(isPantryIngredient), [true, true, true, true, true]);
	assert.deepEqual(['Beurre', 'Vinaigre', 'Huile de sésame'].map(isPantryIngredient), [false, false, false]);
});
