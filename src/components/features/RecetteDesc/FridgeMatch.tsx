import Link from 'next/link';
import { fridgeItemFor, isPantryIngredient } from '@/lib/utils/fridge';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';
import type { RecipePart } from '@/types';

interface FridgeMatchProps {
	recipeParts: RecipePart[];
	/** Frigo de l'utilisateur connecté */
	fridge: string[];
	/** Ouvre l'ajout à la liste de course (ce qui est au frigo y est décoché d'office) */
	onAddMissing: () => void;
}

/**
 * « Vous avez déjà 4 ingrédients sur 6 dans votre frigo » : affiché seulement quand le frigo
 * contient au moins un ingrédient de la recette. Sel, poivre, eau et huile ne comptent pas.
 */
export default function FridgeMatch({ recipeParts, fridge, onAddMissing }: FridgeMatchProps) {
	if (fridge.length === 0) return null;

	// Un ingrédient cité dans plusieurs parties ne compte qu'une fois
	const names = new Map<string, string>();
	for (const ing of recipeParts.flatMap((part) => part.ingredients)) {
		const key = ingredientNameKey(ing.name);
		if (key && !isPantryIngredient(ing.name) && !names.has(key)) names.set(key, ing.name);
	}
	const all = [...names.values()];
	const missing = all.filter((name) => !fridgeItemFor(fridge, name));
	const haveCount = all.length - missing.length;
	if (haveCount === 0) return null;

	return (
		<aside className="recipe-fridge-match" aria-label="Votre frigo">
			<p className="recipe-fridge-match-title">
				<span className="pi pi-box" aria-hidden="true"></span>
				{missing.length === 0
					? 'Vous avez tous les ingrédients dans votre frigo.'
					: `Vous avez déjà ${haveCount} ingrédient${haveCount > 1 ? 's' : ''} sur ${all.length} dans votre frigo.`}
			</p>
			{missing.length > 0 && (
				<p className="recipe-fridge-match-missing">Il manque : {missing.join(', ')}.</p>
			)}
			<div className="recipe-fridge-match-actions">
				{missing.length > 0 && (
					<button type="button" className="recipe-fridge-match-add" onClick={onAddMissing}>
						<span className="pi pi-shopping-cart" aria-hidden="true"></span>
						Ajouter ce qui manque à la liste
					</button>
				)}
				<Link href="/frigo" className="recipe-fridge-match-link">Voir mon frigo</Link>
			</div>
		</aside>
	);
}
