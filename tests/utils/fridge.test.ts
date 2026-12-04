import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fridgeHas, fridgeItemFor, fridgeItemsUsedBy, fridgeKeyMatches, isPantryIngredient, mergeFridges } from '@/lib/utils/fridge';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';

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

test('fridgeKeyMatches : « X de Y » est un autre ingrédient, pluriels ignorés', () => {
	const matches = (fridge: string, recipe: string) => fridgeKeyMatches(ingredientNameKey(fridge), ingredientNameKey(recipe));
	assert.equal(matches('Pommes', 'Pommes de terre'), false);
	assert.equal(matches('Lait', 'Lait de coco'), false);
	assert.equal(matches('Pommes de terre', 'Pomme de terre'), true);
	assert.equal(matches('Pomme de terre', 'Pommes de terre nouvelles'), true);
	assert.equal(matches('Œufs', "Jaunes d'œufs"), true);
	assert.equal(matches('Crème', 'Crème fraîche'), true);
	assert.equal(matches('Pommes', 'Pommes'), true);
	assert.equal(matches('Pomme', 'Compote de pommes'), true);
});

test('fridgeKeyMatches : bouillon, fond, sauce… tirés d\'un ingrédient sont un autre achat', () => {
	const matches = (fridge: string, recipe: string) => fridgeKeyMatches(ingredientNameKey(fridge), ingredientNameKey(recipe));
	assert.equal(matches('Bœuf', 'Bouillon de bœuf'), false);
	assert.equal(matches('Bouillon de bœuf', 'Bœuf'), false);
	assert.equal(matches('Veau', 'Fond de veau'), false);
	assert.equal(matches('Poisson', 'Fumet de poisson'), false);
	assert.equal(matches('Tomates', 'Sauce tomate'), false);
	assert.equal(matches('Tomates', 'Concentré de tomates'), false);
	assert.equal(matches('Érable', "Sirop d'érable"), false);
	assert.equal(matches('Bouillon de bœuf', 'Bouillon de bœuf'), true);
	assert.equal(matches('Bœuf', 'Bœuf haché'), true);
	assert.equal(matches('Chocolat', 'Fondant au chocolat'), true);
	assert.equal(matches('Citron', 'Jus de citron'), true);
});

test('fridgeKeyMatches : un nom collé à un autre n\'est pas le même ingrédient', () => {
	const matches = (fridge: string, recipe: string) => fridgeKeyMatches(ingredientNameKey(fridge), ingredientNameKey(recipe));
	assert.equal(matches('Bœuf', 'Œuf'), false);
	assert.equal(matches('Œufs', 'Bœuf'), false);
	assert.equal(matches('Poire', 'Poireau'), false);
	assert.equal(matches('Œufs', 'Blancs d\'œufs'), true);
	assert.equal(matches('Tomates', 'Tomates cerises'), true);
	assert.equal(matches('Lardons', 'Lardons fumés'), true);
	assert.equal(matches('Poulet', 'Blanc de poulet'), true);
});
