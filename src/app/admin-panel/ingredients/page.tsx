"use client";
import React, { useEffect, useMemo, useState } from 'react';
import './ingredients-admin.css';
import { collection, deleteDoc, deleteField, doc, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/config/firebase';
import AddIngredient from '@/components/features/AddIngredient/AddIngredient';
import IngredientSuggestions from '@/components/features/IngredientSuggestions/IngredientSuggestions';
import { toastMessages } from '@/lib/utils/toast';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog/ConfirmDialog';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { AISLES, guessAisle, isAisleId, type AisleId } from '@/lib/utils/aisles';

interface Ingredient {
	id: string;
	name: string;
	price: number;
	unit: string;
	createdAt?: Date;
	updatedAt?: Date;
	inStock?: boolean;
	/** Rayon choisi par un admin ; sinon déduit du nom (guessAisle) */
	aisle?: AisleId;
}

export default function IngredientsAdminPage() {
	const [ingredients, setIngredients] = useState<Ingredient[]>([]);
	const [loading, setLoading] = useState<boolean>(true);
	const [globalFilter, setGlobalFilter] = useState<string>('');
	/** '' : tous ; 'a-classer' : rangés en « Autres » faute de mot reconnu ; sinon un rayon */
	const [aisleFilter, setAisleFilter] = useState<string>('');
	const [editingCell, setEditingCell] = useState<{ id: string; field: string } | null>(null);
	const [editValue, setEditValue] = useState<string>('');
	const { showToast } = useToast();
	const { confirm, visible, dialogState, handleAccept, handleReject } = useConfirmDialog();

	// Liste des ingrédients, mise à jour en direct
	useEffect(() => {
		setLoading(true);
		const ingredientsQuery = query(
			collection(db, "ingredients"),
			orderBy("name", "asc")
		);

		return onSnapshot(ingredientsQuery, (querySnapshot) => {
			const ingredientsData: Ingredient[] = querySnapshot.docs.map((doc) => {
				const data = doc.data();
				return {
					name: data.name,
					price: data.price,
					unit: data.unit,
					id: doc.id,
					createdAt: data.createdAt?.toDate(),
					updatedAt: data.updatedAt?.toDate(),
					inStock: data.inStock ?? true,
					aisle: isAisleId(data.aisle) ? data.aisle : undefined
				} as Ingredient;
			});

			setIngredients(ingredientsData);
			setLoading(false);
		}, (error) => {
			console.error("Error getting ingredients:", error);
			showToast({
				severity: 'error',
				summary: toastMessages.error.default,
				detail: 'Impossible de charger les ingrédients'
			});
			setLoading(false);
		});
	}, [showToast]);

	const confirmDelete = (ingredientId: string, name: string) => {
		confirm({
			message: `Êtes-vous sûr de vouloir supprimer l'ingrédient "${name}" ?`,
			header: 'Confirmation de suppression',
			icon: 'pi pi-exclamation-triangle',
			acceptLabel: 'Oui',
			rejectLabel: 'Non',
			onAccept: () => handleDelete(ingredientId)
		});
	};

	const handleDelete = async (ingredientId: string) => {
		try {
			await deleteDoc(doc(db, 'ingredients', ingredientId));
			showToast({
				severity: 'success',
				summary: toastMessages.success.default,
				detail: toastMessages.success.delete
			});
		} catch (error) {
			console.error('Erreur de suppression:', error);
			showToast({
				severity: 'error',
				summary: toastMessages.error.default,
				detail: toastMessages.error.delete,
				life: 3000
			});
		}
	};

	const startEdit = (ingredient: Ingredient, field: string) => {
		setEditingCell({ id: ingredient.id, field });
		setEditValue(field === 'price' ? ingredient.price.toString() : ingredient[field as keyof Ingredient]?.toString() || '');
	};

	const cancelEdit = () => {
		setEditingCell(null);
		setEditValue('');
	};

	const saveEdit = async (ingredient: Ingredient) => {
		if (!editingCell) return;

		try {
			const updateData: Record<string, string | number | Date> = {
				updatedAt: new Date()
			};

			if (editingCell.field === 'price') {
				updateData[editingCell.field] = parseFloat(editValue) || 0;
			} else {
				updateData[editingCell.field] = editValue;
			}

			await updateDoc(doc(db, 'ingredients', ingredient.id), updateData);

			showToast({
				severity: 'success',
				summary: 'Succès',
				detail: 'Ingrédient mis à jour avec succès',
				life: 3000
			});

			setEditingCell(null);
			setEditValue('');
		} catch (error) {
			console.error('Erreur de mise à jour:', error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de mettre à jour l\'ingrédient',
				life: 3000
			});
		}
	};

	const toggleStock = async (ingredient: Ingredient) => {
		try {
			await updateDoc(doc(db, 'ingredients', ingredient.id), {
				inStock: !ingredient.inStock,
				updatedAt: new Date()
			});

			showToast({
				severity: 'success',
				summary: 'Succès',
				detail: `Ingrédient marqué comme ${!ingredient.inStock ? 'en stock' : 'en rupture'}`,
				life: 3000
			});
		} catch (error) {
			console.error('Erreur de mise à jour du stock:', error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de mettre à jour le stock',
				life: 3000
			});
		}
	};

	/** « Automatique » efface le champ : le rayon redevient celui déduit du nom */
	const changeAisle = async (ingredient: Ingredient, value: string) => {
		try {
			await updateDoc(doc(db, 'ingredients', ingredient.id), {
				aisle: isAisleId(value) ? value : deleteField(),
				updatedAt: new Date()
			});
		} catch (error) {
			console.error('Erreur de mise à jour du rayon:', error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de changer le rayon',
				life: 3000
			});
		}
	};

	const formatDate = (date?: Date) => {
		if (!date) return '-';
		return date.toLocaleDateString('fr-FR', {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	};

	// Rayon de chaque fiche : celui choisi, sinon celui déduit du nom
	const guessedAisles = useMemo(
		() => new Map(ingredients.map((ingredient) => [ingredient.id, guessAisle(ingredient.name)])),
		[ingredients]
	);
	const aisleOf = (ingredient: Ingredient): AisleId => ingredient.aisle ?? guessedAisles.get(ingredient.id) ?? 'autres';
	const toClassify = (ingredient: Ingredient) => !ingredient.aisle && guessedAisles.get(ingredient.id) === 'autres';
	const countByAisle = new Map<AisleId, number>();
	for (const ingredient of ingredients) {
		countByAisle.set(aisleOf(ingredient), (countByAisle.get(aisleOf(ingredient)) ?? 0) + 1);
	}
	const toClassifyCount = ingredients.filter(toClassify).length;

	const filteredIngredients = ingredients.filter(ingredient =>
		(ingredient.name.toLowerCase().includes(globalFilter.toLowerCase()) ||
			ingredient.unit.toLowerCase().includes(globalFilter.toLowerCase())) &&
		(aisleFilter === '' ||
			(aisleFilter === 'a-classer' ? toClassify(ingredient) : aisleOf(ingredient) === aisleFilter))
	);

	if (loading) {
		return (
			<div className="loading-container">
				<div className="spinner"></div>
				<p>Chargement des ingrédients...</p>
			</div>
		);
	}

	return (
		<div className="ingredients-admin">
			{dialogState && (
				<ConfirmDialog
					visible={visible}
					message={dialogState.message}
					header={dialogState.header}
					icon={dialogState.icon}
					acceptLabel={dialogState.acceptLabel}
					rejectLabel={dialogState.rejectLabel}
					onAccept={handleAccept}
					onReject={handleReject}
				/>
			)}

			<div className="table-header">
				<h1>Ingrédients</h1>
				<div className="table-header-actions">
					<div className="input-icon-left">
						<i className="pi pi-search" />
						<input
							type="text"
							value={globalFilter}
							onChange={(e) => setGlobalFilter(e.target.value)}
							placeholder="Rechercher..."
							className="search-input"
						/>
					</div>
					<select
						value={aisleFilter}
						onChange={(e) => setAisleFilter(e.target.value)}
						className="aisle-filter"
						aria-label="Filtrer par rayon"
					>
						<option value="">Tous les rayons ({ingredients.length})</option>
						<option value="a-classer">À classer : aucun mot reconnu ({toClassifyCount})</option>
						{AISLES.map((aisle) => (
							<option key={aisle.id} value={aisle.id}>
								{aisle.label} ({countByAisle.get(aisle.id) ?? 0})
							</option>
						))}
					</select>
					<AddIngredient />
				</div>
			</div>

			<IngredientSuggestions />

			<div className="table-container">
				{filteredIngredients.length === 0 ? (
					<div className="empty-message">Aucun ingrédient trouvé</div>
				) : (
					<table className="ingredients-table">
						<thead>
							<tr>
								<th>Nom</th>
								<th>Prix</th>
								<th>Unité</th>
								<th>Rayon</th>
								<th>Stock</th>
								<th>Créé le</th>
								<th>Modifié le</th>
								<th>Actions</th>
							</tr>
						</thead>
						<tbody>
							{filteredIngredients.map((ingredient) => (
								<tr key={ingredient.id} className={ingredient.inStock ? '' : 'out-of-stock'}>
									<td>
										{editingCell?.id === ingredient.id && editingCell.field === 'name' ? (
											<div className="cell-edit">
												<input
													type="text"
													value={editValue}
													onChange={(e) => setEditValue(e.target.value)}
													onKeyDown={(e) => {
														if (e.key === 'Enter') saveEdit(ingredient);
														if (e.key === 'Escape') cancelEdit();
													}}
													autoFocus
													className="cell-input"
												/>
												<div className="cell-actions">
													<button onClick={() => saveEdit(ingredient)} className="btn-save" title="Enregistrer">
														<i className="pi pi-check"></i>
													</button>
													<button onClick={cancelEdit} className="btn-cancel" title="Annuler">
														<i className="pi pi-times"></i>
													</button>
												</div>
											</div>
										) : (
											<span
												className="editable-cell"
												onClick={() => startEdit(ingredient, 'name')}
												title="Cliquer pour éditer"
											>
												{ingredient.name}
											</span>
										)}
									</td>
									<td>
										{editingCell?.id === ingredient.id && editingCell.field === 'price' ? (
											<div className="cell-edit">
												<input
													type="number"
													step="0.01"
													value={editValue}
													onChange={(e) => setEditValue(e.target.value)}
													onKeyDown={(e) => {
														if (e.key === 'Enter') saveEdit(ingredient);
														if (e.key === 'Escape') cancelEdit();
													}}
													autoFocus
													className="cell-input"
												/>
												<div className="cell-actions">
													<button onClick={() => saveEdit(ingredient)} className="btn-save" title="Enregistrer">
														<i className="pi pi-check"></i>
													</button>
													<button onClick={cancelEdit} className="btn-cancel" title="Annuler">
														<i className="pi pi-times"></i>
													</button>
												</div>
											</div>
										) : (
											<span
												className="editable-cell"
												onClick={() => startEdit(ingredient, 'price')}
												title="Cliquer pour éditer"
											>
												{ingredient.price.toFixed(2)} €
											</span>
										)}
									</td>
									<td>
										{editingCell?.id === ingredient.id && editingCell.field === 'unit' ? (
											<div className="cell-edit">
												<input
													type="text"
													value={editValue}
													onChange={(e) => setEditValue(e.target.value)}
													onKeyDown={(e) => {
														if (e.key === 'Enter') saveEdit(ingredient);
														if (e.key === 'Escape') cancelEdit();
													}}
													autoFocus
													className="cell-input"
												/>
												<div className="cell-actions">
													<button onClick={() => saveEdit(ingredient)} className="btn-save" title="Enregistrer">
														<i className="pi pi-check"></i>
													</button>
													<button onClick={cancelEdit} className="btn-cancel" title="Annuler">
														<i className="pi pi-times"></i>
													</button>
												</div>
											</div>
										) : (
											<span
												className="editable-cell"
												onClick={() => startEdit(ingredient, 'unit')}
												title="Cliquer pour éditer"
											>
												{ingredient.unit}
											</span>
										)}
									</td>
									<td>
										<select
											className={`aisle-select ${ingredient.aisle ? '' : 'is-auto'}`}
											value={ingredient.aisle ?? ''}
											onChange={(e) => changeAisle(ingredient, e.target.value)}
											aria-label={`Rayon de ${ingredient.name}`}
										>
											<option value="">
												Auto : {AISLES.find((a) => a.id === guessAisle(ingredient.name))?.label}
											</option>
											{AISLES.map((aisle) => (
												<option key={aisle.id} value={aisle.id}>{aisle.label}</option>
											))}
										</select>
									</td>
									<td>
										<span
											className={`stock-badge ${ingredient.inStock ? 'in-stock' : 'out-of-stock'}`}
											onClick={() => toggleStock(ingredient)}
											title="Cliquer pour changer le statut"
										>
											{ingredient.inStock ? 'En stock' : 'Rupture'}
										</span>
									</td>
									<td>{formatDate(ingredient.createdAt)}</td>
									<td>{formatDate(ingredient.updatedAt)}</td>
									<td>
										<button
											className="btn-action btn-danger"
											onClick={() => confirmDelete(ingredient.id, ingredient.name)}
											title="Supprimer"
										>
											<i className="pi pi-trash"></i>
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</div>
		</div>
	);
}
