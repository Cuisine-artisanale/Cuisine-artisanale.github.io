"use client";
import React, { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { trackEvent } from '@/lib/analytics/track';
import { fridgeItemFor } from '@/lib/utils/fridge';
import type { FormattedAmount } from '@/lib/utils/units';
import type { Recipe, Ingredient } from '@/types';

interface AddIngredientsDialogProps {
	recette: Recipe;
	userId: string;
	/** Ingrédients proposés à l'ouverture (tous cochés, sauf ceux du frigo) ; null : fenêtre fermée */
	ingredients: Ingredient[] | null;
	/** Quantité affichée, ajustée au nombre de personnes choisi sur la fiche */
	amount: (ing: Ingredient) => FormattedAmount;
	onClose: () => void;
}

/** Fenêtre « Ajouter les ingrédients à votre liste de course » de la fiche recette */
const AddIngredientsDialog: React.FC<AddIngredientsDialogProps> = ({ recette, userId, ingredients, amount, onClose }) => {
	const { showToast } = useToast();
	const [selectedIngredients, setSelectedIngredients] = useState<Set<string>>(new Set());
	// Frigo de l'utilisateur : ce qu'il a déjà n'est pas coché d'office
	const [fridgeItems, setFridgeItems] = useState<string[]>([]);

	// À chaque ouverture : tous les ingrédients cochés, sauf ceux déjà au frigo (décochés dès que le frigo est lu)
	useEffect(() => {
		if (!ingredients) return;
		setSelectedIngredients(new Set(ingredients.map((ing) => ing.id)));
		setFridgeItems([]);
		let cancelled = false;
		import('@/lib/services/fridge.service')
			.then(({ getCurrentFridge }) => getCurrentFridge(userId))
			.then((fridge) => {
				if (cancelled || fridge.length === 0) return;
				setFridgeItems(fridge);
				const inFridge = new Set(ingredients.filter((ing) => fridgeItemFor(fridge, ing.name)).map((ing) => ing.id));
				setSelectedIngredients((current) => new Set([...current].filter((ingId) => !inFridge.has(ingId))));
			})
			.catch((error) => console.error('Frigo non lu :', error));
		return () => { cancelled = true; };
	}, [ingredients, userId]);

	const handleToggleIngredient = (ingredientId: string) => {
		setSelectedIngredients((current) => {
			const next = new Set(current);
			if (next.has(ingredientId)) next.delete(ingredientId);
			else next.add(ingredientId);
			return next;
		});
	};

	const handleAddSelectedIngredients = async () => {
		if (!recette.id) return;

		try {
			// Quantités ajustées au nombre de personnes choisi
			const allIngredients: Ingredient[] = [];
			recette.recipeParts.forEach((part) => {
				part.ingredients.forEach((ing) => {
					if (selectedIngredients.has(ing.id)) {
						const a = amount(ing);
						allIngredients.push({ ...ing, quantity: a.quantity, unit: a.unit, ...(a.unitId ? { unitId: a.unitId } : {}) });
					}
				});
			});

			if (allIngredients.length === 0) {
				showToast({
					severity: 'warn',
					summary: 'Attention',
					detail: 'Veuillez sélectionner au moins un ingrédient'
				});
				return;
			}

			const { addIngredientsToShoppingList } = await import('@/lib/services/shopping.service');
			await addIngredientsToShoppingList(userId, allIngredients, recette.id, recette.title);

			trackEvent('list_add');
			onClose();
			showToast({
				severity: 'success',
				summary: 'Ingrédients ajoutés',
				detail: `${allIngredients.length} ingrédient(s) ajouté(s) à votre liste de course`
			});
		} catch (error) {
			console.error('Error adding ingredients to shopping list:', error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible d\'ajouter les ingrédients à la liste de course'
			});
		}
	};

	return (
		<Dialog
			header="Ajouter les ingrédients à votre liste de course"
			visible={ingredients !== null}
			style={{ width: '90vw', maxWidth: '600px' }}
			onHide={onClose}
			footer={
				<div>
					<Button label="Annuler" icon="pi pi-times" onClick={onClose} className="p-button-text" />
					<Button label="Ajouter à la liste" icon="pi pi-check" onClick={handleAddSelectedIngredients} className="p-button-primary" />
				</div>
			}
		>
			<div className="add-ingredients-dialog">
				<p className="add-ingredients-intro">
					Sélectionnez les ingrédients que vous souhaitez ajouter à votre liste de course :
				</p>
				{recette.recipeParts.some((part) => part.ingredients.some((ing) => fridgeItemFor(fridgeItems, ing.name))) && (
					<p className="add-ingredients-fridge-note">
						<i className="pi pi-box" aria-hidden="true"></i>
						Les ingrédients déjà dans votre frigo sont décochés.
					</p>
				)}
				<div className="ingredients-list">
					{recette.recipeParts.map((part, partIndex) => (
						<div key={partIndex} className="ingredients-part">
							{part.ingredients.length > 0 && (
								<>
									<h4 className="add-ingredients-part-title">{part.title}</h4>
									{part.ingredients.map((ingredient) => (
										<div
											key={ingredient.id}
											className="ingredient-item"
											onClick={() => handleToggleIngredient(ingredient.id)}
										>
											<Checkbox
												checked={selectedIngredients.has(ingredient.id)}
												onChange={() => handleToggleIngredient(ingredient.id)}
												className="ingredient-item-checkbox"
											/>
											<div className="ingredient-item-body">
												<div className="ingredient-item-name">
													{ingredient.name}
													{fridgeItemFor(fridgeItems, ingredient.name) && (
														<span className="ingredient-in-fridge">
															<i className="pi pi-box" aria-hidden="true"></i>
															Déjà au frigo
														</span>
													)}
												</div>
												{amount(ingredient).text && (
													<div className="ingredient-item-amount">{amount(ingredient).text}</div>
												)}
											</div>
										</div>
									))}
								</>
							)}
						</div>
					))}
				</div>
			</div>
		</Dialog>
	);
};

export default AddIngredientsDialog;
