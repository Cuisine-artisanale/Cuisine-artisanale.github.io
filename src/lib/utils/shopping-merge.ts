import { ingredientNameKey } from '@/lib/utils/ingredient-name';
import { addAmounts, type UnitIndex } from '@/lib/utils/units';
import type { ShoppingListItem } from '@/types/shopping.types';

/**
 * Ajoute des articles à une liste de course sans doublon. Deux articles sont « le même »
 * s'ils ont la même clé de nom (« Œufs » = « oeuf », comme l'encadré « Ingrédients partagés »
 * des collections) et que l'article déjà présent n'est pas coché.
 *
 * - Quantités d'unités compatibles : additionnées (500 g + 1 kg = 1,5 kg).
 * - Article sans quantité (« Sel ») déjà présent sous ce nom : rien n'est ajouté.
 * - Article déjà présent sans quantité, nouveau avec : la quantité est reportée sur l'existant.
 * - Unités incompatibles (2 gousses + 10 g) : nouvelle ligne.
 *
 * Les articles de `items` peuvent être modifiés ; la liste renvoyée est à enregistrer.
 */
export function mergeShoppingItems(items: ShoppingListItem[], newItems: ShoppingListItem[], index: UnitIndex): ShoppingListItem[] {
	const merged = [...items];

	for (const newItem of newItems) {
		const key = ingredientNameKey(newItem.name);
		const sameName = merged.filter((item) => !item.checked && ingredientNameKey(item.name) === key);

		if (sameName.length === 0) {
			merged.push(newItem);
			continue;
		}

		// Pas de quantité : l'ingrédient est déjà sur la liste
		if (!newItem.quantity) continue;

		const withSum = sameName
			.filter((item) => item.quantity)
			.map((item) => ({ item, sum: addAmounts(item, newItem, index) }))
			.find(({ sum }) => sum);
		if (withSum?.sum) {
			withSum.item.quantity = withSum.sum.quantity;
			withSum.item.unit = withSum.sum.unit;
			if (withSum.sum.unitId) withSum.item.unitId = withSum.sum.unitId;
			continue;
		}

		const withoutQuantity = sameName.find((item) => !item.quantity);
		if (withoutQuantity) {
			withoutQuantity.quantity = newItem.quantity;
			withoutQuantity.unit = newItem.unit;
			if (newItem.unitId) withoutQuantity.unitId = newItem.unitId;
			else delete withoutQuantity.unitId;
			continue;
		}

		merged.push(newItem);
	}

	return merged;
}
