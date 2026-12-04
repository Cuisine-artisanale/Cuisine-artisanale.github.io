import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupByAisle, guessAisle } from '@/lib/utils/aisles';

const CASES: [string, string][] = [
	['Œufs', 'cremerie'], ["Jaunes d'œufs", 'cremerie'], ['Lait de coco', 'epicerie-salee'], ['Lait entier', 'cremerie'],
	['Crème fraîche épaisse', 'cremerie'], ['Pâte feuilletée', 'cremerie'], ['Pâtes', 'epicerie-salee'],
	['Bouillon de poulet', 'epicerie-salee'], ['Blanc de poulet', 'boucherie'], ['Filet mignon de porc', 'boucherie'],
	['Pommes de terre', 'fruits-legumes'], ["Gousse d'ail", 'fruits-legumes'], ['Sucre glace', 'epicerie-sucree'],
	['Poivre noir', 'epices'], ['Poivron rouge', 'fruits-legumes'], ['Sel', 'epices'], ['Eau', 'boissons'],
	['Jus de citron', 'fruits-legumes'], ["Huile d'olive", 'epicerie-salee'], ['Raisins secs', 'epicerie-sucree'],
	['Raisin', 'fruits-legumes'], ['Petits pois surgelés', 'surgeles'], ['Petits pois', 'fruits-legumes'],
	['Pois chiches', 'epicerie-salee'], ['Noix de Saint-Jacques', 'poissonnerie'], ['Farine', 'epicerie-sucree'],
	['Chocolat noir', 'epicerie-sucree'], ['Riz', 'epicerie-salee'], ['Lardons fumés', 'boucherie'], ['Vin blanc', 'boissons'],
	['Tomates pelées', 'epicerie-salee'], ['Tomates', 'fruits-legumes'], ['Sauce soja', 'epices'], ['Pain de mie', 'boulangerie'],
	['Gruyère râpé', 'cremerie'], ['Saumon fumé', 'poissonnerie'], ['Crème de marrons', 'epicerie-sucree'],
	['Vinaigre balsamique', 'epices'], ['Ail en poudre', 'epices'], ['Gingembre moulu', 'epices'], ['Gingembre', 'fruits-legumes'],
	['Noix de muscade', 'epices'], ["Thon à l'huile", 'epicerie-salee'], ['Plat de côte', 'boucherie'], ['Tofu ferme', 'cremerie'],
	["Pain d'épices", 'epicerie-sucree'], ['Tomates séchées', 'epicerie-salee'], ['Baies de genièvre', 'epices'],
	['Coq fermier', 'boucherie'], ['Truc inconnu', 'autres'], ['', 'autres'],
];

test('guessAisle range les ingrédients courants', () => {
	const wrong = CASES
		.map(([name, expected]) => ({ name, expected, got: guessAisle(name) }))
		.filter(({ expected, got }) => got !== expected);
	assert.deepEqual(wrong, []);
});

test('groupByAisle suit l\'ordre des rayons et garde l\'ordre des articles', () => {
	const groups = groupByAisle(['Sel', 'Tomate', 'Beurre', 'Oignon'], guessAisle);
	assert.deepEqual(groups.map((g) => [g.aisle.id, g.items]), [
		['fruits-legumes', ['Tomate', 'Oignon']],
		['cremerie', ['Beurre']],
		['epices', ['Sel']],
	]);
});
