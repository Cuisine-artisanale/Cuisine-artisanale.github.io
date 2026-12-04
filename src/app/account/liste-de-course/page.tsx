"use client";
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './liste-de-course.css';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import RequireEmailVerification from '@/components/ui/RequireEmailVerification/RequireEmailVerification';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import {
	getOrCreateShoppingList,
	addShoppingListItem,
	updateShoppingListItem,
	removeShoppingListItem,
	removeShoppingListItems,
	clearShoppingList
} from '@/lib/services/shopping.service';
import type { ShoppingList, ShoppingListItem } from '@/types/shopping.types';
import { itemRecipes } from '@/lib/utils/shopping-merge';
import { trackEvent } from '@/lib/analytics/track';
import { AISLES, groupByAisle, guessAisle, isAisleId, type AisleId } from '@/lib/utils/aisles';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Checkbox } from 'primereact/checkbox';
import { Dialog } from 'primereact/dialog';
import { confirmDialog } from 'primereact/confirmdialog';
import { ConfirmDialog } from 'primereact/confirmdialog';

export default function ListeDeCoursePage() {
	const { user } = useAuth();
	const { showToast } = useToast();
	const [shoppingList, setShoppingList] = useState<ShoppingList | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [newItemName, setNewItemName] = useState('');
	const [newItemQuantity, setNewItemQuantity] = useState('');
	const [newItemUnit, setNewItemUnit] = useState('');
	const [showAddDialog, setShowAddDialog] = useState(false);

	const fetchShoppingList = useCallback(async () => {
		try {
			setLoading(true);
			setError(null);

			if (!user) {
				setError("Utilisateur non connecté");
				return;
			}

			const list = await getOrCreateShoppingList(user.uid);
			setShoppingList(list);
		} catch (error) {
			console.error("Error fetching shopping list:", error);
			setError(navigator.onLine
				? "Erreur lors du chargement de la liste de course"
				: "Pas de connexion : ouvrez une fois votre liste avec du réseau pour la retrouver hors ligne");
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de charger la liste de course'
			});
		} finally {
			setLoading(false);
		}
	}, [user, showToast]);

	useEffect(() => {
		if (user) {
			fetchShoppingList();
		}
	}, [user, fetchShoppingList]);

	// Rayons fixés par un admin dans le catalogue ; sans eux (hors ligne…), le rayon est déduit du nom
	const [catalogAisles, setCatalogAisles] = useState<Map<string, AisleId>>(() => new Map());
	useEffect(() => {
		let cancelled = false;
		import('@/lib/services/ingredient-catalog.service')
			.then(({ getCatalogAisles }) => getCatalogAisles())
			.then((aisles) => { if (!cancelled) setCatalogAisles(aisles); })
			.catch((error) => console.error("Error loading catalog aisles:", error));
		return () => { cancelled = true; };
	}, []);

	// Rayons choisis par l'utilisateur, retenus par ingrédient sur son compte
	const [aisleChoices, setAisleChoices] = useState<Map<string, AisleId>>(() => new Map());
	useEffect(() => {
		if (!user) return;
		let cancelled = false;
		import('@/lib/services/aisle-choices.service')
			.then(({ getAisleChoices }) => getAisleChoices(user.uid))
			.then((choices) => { if (!cancelled) setAisleChoices(choices); })
			.catch((error) => console.error("Error loading aisle choices:", error));
		return () => { cancelled = true; };
	}, [user]);

	/** Rayon de l'article sans le choix de l'utilisateur : catalogue, sinon déduit du nom */
	const defaultAisle = useCallback(
		(item: ShoppingListItem): AisleId => catalogAisles.get(ingredientNameKey(item.name)) ?? guessAisle(item.name),
		[catalogAisles]
	);

	/** Rayon choisi par l'utilisateur (item.aisle : choix fait sur l'article avant que les choix soient retenus) */
	const chosenAisle = useCallback(
		(item: ShoppingListItem): AisleId | undefined => aisleChoices.get(ingredientNameKey(item.name)) ?? item.aisle,
		[aisleChoices]
	);

	// Dans chaque rayon, ce qui reste à prendre d'abord, les articles cochés en bas
	const aisleGroups = useMemo(
		() => groupByAisle(
			[...(shoppingList?.items ?? [])].sort((a, b) => Number(a.checked) - Number(b.checked)),
			(item) => chosenAisle(item) ?? defaultAisle(item)
		),
		[shoppingList, chosenAisle, defaultAisle]
	);

	/**
	 * Range l'ingrédient dans un autre rayon, pour cet article et les prochains du même nom ;
	 * une valeur vide revient au rayon automatique.
	 */
	const handleChangeAisle = async (item: ShoppingListItem, value: string) => {
		if (!shoppingList || !user) return;
		const aisle = isAisleId(value) ? value : null;
		const key = ingredientNameKey(item.name);
		const previous = aisleChoices.get(key);
		const setChoice = (next: AisleId | null | undefined) => setAisleChoices((current) => {
			const updated = new Map(current);
			if (next) updated.set(key, next);
			else updated.delete(key);
			return updated;
		});
		setChoice(aisle);
		// L'ancien choix enregistré sur l'article est remplacé par celui du compte
		if (item.aisle) {
			setShoppingList((current) => current && {
				...current,
				items: current.items.map(i => (i.id === item.id ? { ...i, aisle: undefined } : i))
			});
		}
		try {
			const { setAisleChoice } = await import('@/lib/services/aisle-choices.service');
			await setAisleChoice(user.uid, item.name, aisle);
			trackEvent('aisle_change');
			if (item.aisle) await updateShoppingListItem(shoppingList.id, item.id, { aisle: undefined });
		} catch (error) {
			console.error("Error changing item aisle:", error);
			setChoice(previous);
			fetchShoppingList();
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de changer le rayon'
			});
		}
	};

	// Les modifications s'affichent tout de suite : hors ligne, Firestore les applique sur l'appareil
	// mais ne confirme l'écriture qu'au retour du réseau (attendre bloquerait la liste en magasin)
	const setItemChecked = (itemId: string, checked: boolean) => {
		setShoppingList((current) => current && {
			...current,
			items: current.items.map(i => (i.id === itemId ? { ...i, checked } : i))
		});
	};

	const handleToggleItem = async (item: ShoppingListItem) => {
		if (!shoppingList) return;

		setItemChecked(item.id, !item.checked);
		try {
			await updateShoppingListItem(shoppingList.id, item.id, {
				checked: !item.checked
			});
		} catch (error) {
			console.error("Error toggling item:", error);
			setItemChecked(item.id, item.checked);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de mettre à jour l\'élément'
			});
		}
	};

	const handleDeleteItem = (item: ShoppingListItem) => {
		if (!shoppingList) return;

		confirmDialog({
			message: `Êtes-vous sûr de vouloir supprimer "${item.name}" de votre liste ?`,
			header: 'Confirmation de suppression',
			icon: 'pi pi-exclamation-triangle',
			accept: async () => {
				const previous = shoppingList;
				setShoppingList({
					...shoppingList,
					items: shoppingList.items.filter(i => i.id !== item.id)
				});
				showToast({
					severity: 'success',
					summary: 'Supprimé',
					detail: 'Élément retiré de la liste'
				});
				try {
					await removeShoppingListItem(shoppingList.id, item.id);
				} catch (error) {
					console.error("Error deleting item:", error);
					setShoppingList(previous);
					showToast({
						severity: 'error',
						summary: 'Erreur',
						detail: 'Impossible de supprimer l\'élément'
					});
				}
			}
		});
	};

	const handleAddItem = async () => {
		if (!newItemName.trim()) {
			showToast({
				severity: 'warn',
				summary: 'Attention',
				detail: 'Veuillez saisir un nom d\'ingrédient'
			});
			return;
		}

		if (!shoppingList) return;

		const newItem: ShoppingListItem = {
			id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
			name: newItemName.trim(),
			quantity: newItemQuantity.trim() || undefined,
			unit: newItemUnit.trim() || undefined,
			checked: false,
			createdAt: new Date()
		};

		const previous = shoppingList;
		setShoppingList({
			...shoppingList,
			items: [...shoppingList.items, newItem]
		});

		// Réinitialiser le formulaire
		setNewItemName('');
		setNewItemQuantity('');
		setNewItemUnit('');
		setShowAddDialog(false);
		showToast({
			severity: 'success',
			summary: 'Ajouté',
			detail: 'Élément ajouté à la liste'
		});

		try {
			await addShoppingListItem(user!.uid, newItem);
		} catch (error) {
			console.error("Error adding item:", error);
			setShoppingList(previous);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible d\'ajouter l\'élément'
			});
		}
	};

	const handleClearList = () => {
		if (!shoppingList) return;

		confirmDialog({
			message: 'Êtes-vous sûr de vouloir vider toute la liste de course ?',
			header: 'Confirmation',
			icon: 'pi pi-exclamation-triangle',
			accept: async () => {
				const previous = shoppingList;
				setShoppingList({
					...shoppingList,
					items: []
				});
				showToast({
					severity: 'success',
					summary: 'Liste vidée',
					detail: 'Tous les éléments ont été supprimés'
				});
				try {
					await clearShoppingList(shoppingList.id);
				} catch (error) {
					console.error("Error clearing list:", error);
					setShoppingList(previous);
					showToast({
						severity: 'error',
						summary: 'Erreur',
						detail: 'Impossible de vider la liste'
					});
				}
			}
		});
	};

	/** Courses rapportées : les articles cochés vont au frigo (page /frigo) et quittent la liste */
	const handleStoreInFridge = () => {
		if (!shoppingList || !user) return;
		const checkedItems = shoppingList.items.filter(item => item.checked);
		if (checkedItems.length === 0) return;
		const count = checkedItems.length;

		confirmDialog({
			message: `Ranger ${count} article${count > 1 ? 's' : ''} acheté${count > 1 ? 's' : ''} au frigo ? ${count > 1 ? 'Ils seront retirés' : 'Il sera retiré'} de la liste de course.`,
			header: 'Ranger au frigo',
			icon: 'pi pi-box',
			acceptLabel: 'Ranger au frigo',
			rejectLabel: 'Annuler',
			accept: async () => {
				const userId = user.uid;
				const listId = shoppingList.id;
				try {
					const { addToAccountFridge } = await import('@/lib/services/fridge.service');
					const { stored, added, full } = await addToAccountFridge(userId, checkedItems.map(item => item.name));
					// Seuls les articles désormais au frigo quittent la liste (frigo plein : les autres restent)
					const storedSet = new Set(stored);
					const removedIds = checkedItems.filter(item => storedSet.has(item.name)).map(item => item.id);
					if (removedIds.length > 0) {
						setShoppingList((current) => current && {
							...current,
							items: current.items.filter(item => !removedIds.includes(item.id))
						});
						await removeShoppingListItems(listId, removedIds);
						trackEvent('list_to_fridge');
					}
					const already = stored.length - added;
					showToast({
						severity: full.length > 0 ? 'warn' : 'success',
						summary: 'Rangé au frigo',
						detail: [
							added > 0 ? `${added} ingrédient${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''} au frigo` : 'Rien de nouveau au frigo',
							already > 0 ? `${already} déjà présent${already > 1 ? 's' : ''}` : '',
							full.length > 0 ? `frigo plein : ${full.join(', ')} reste${full.length > 1 ? 'nt' : ''} sur la liste` : ''
						].filter(Boolean).join(' · ')
					});
				} catch (error) {
					console.error("Error storing items in fridge:", error);
					fetchShoppingList();
					showToast({
						severity: 'error',
						summary: 'Erreur',
						detail: 'Impossible de ranger les articles au frigo'
					});
				}
			}
		});
	};

	const getCheckedCount = () => {
		if (!shoppingList) return 0;
		return shoppingList.items.filter(item => item.checked).length;
	};

	const getTotalCount = () => {
		if (!shoppingList) return 0;
		return shoppingList.items.length;
	};

	if (loading) {
		return (
			<RequireEmailVerification>
				<div className="shopping-list-loading">
					<div className="spinner"></div>
					<p>Chargement de votre liste de course...</p>
				</div>
			</RequireEmailVerification>
		);
	}

	return (
		<RequireEmailVerification>
			<ConfirmDialog />
			<div className="shopping-list-page">
				<div className="shopping-list-header">
					<div>
						<h2>Liste de Course</h2>
						{shoppingList && (
							<p className="shopping-list-stats">
								{getCheckedCount()} / {getTotalCount()} éléments cochés
							</p>
						)}
					</div>
					<div className="shopping-list-actions">
						<Button
							label="Ajouter un élément"
							icon="pi pi-plus"
							onClick={() => setShowAddDialog(true)}
							className="p-button-primary"
						/>
						{getCheckedCount() > 0 && (
							<Button
								label={`Ranger au frigo (${getCheckedCount()})`}
								icon="pi pi-box"
								onClick={handleStoreInFridge}
								outlined
							/>
						)}
						{shoppingList && shoppingList.items.length > 0 && (
							<Button
								label="Vider la liste"
								icon="pi pi-trash"
								onClick={handleClearList}
								severity="danger"
								outlined
							/>
						)}
					</div>
				</div>

				{error && (
					<div className="error-message">
						<i className="pi pi-exclamation-triangle"></i>
						<span>{error}</span>
					</div>
				)}

				{shoppingList && shoppingList.items.length === 0 ? (
					<div className="empty-state">
						<i className="pi pi-shopping-cart empty-icon"></i>
						<h3>Votre liste de course est vide</h3>
						<p>Ajoutez des ingrédients depuis vos recettes ou manuellement</p>
						<Button
							label="Ajouter un élément"
							icon="pi pi-plus"
							onClick={() => setShowAddDialog(true)}
							className="p-button-primary"
						/>
					</div>
				) : (
					<div className="shopping-list-container">
						{aisleGroups.map(({ aisle, items }) => (
							<section key={aisle.id} className="shopping-list-aisle" aria-labelledby={`rayon-${aisle.id}`}>
								<h3 id={`rayon-${aisle.id}`} className="shopping-list-aisle-title">
									{aisle.label}
									<span className="shopping-list-aisle-count">
										{items.filter((item) => item.checked).length} / {items.length}
									</span>
								</h3>
								<div className="shopping-list-items">
									{items.map((item) => (
										<div
											key={item.id}
											className={`shopping-list-item ${item.checked ? 'checked' : ''}`}
										>
											<div className="item-checkbox">
												<Checkbox
													checked={item.checked}
													onChange={() => handleToggleItem(item)}
												/>
											</div>
											<div className="item-content">
												<div className="item-name">{item.name}</div>
												{(item.quantity || item.unit) && (
													<div className="item-quantity">
														{item.quantity} {item.unit}
													</div>
												)}
												{itemRecipes(item).some((r) => r.title) && (
													<div className="item-recipe">
														<i className="pi pi-book"></i>
														{itemRecipes(item).map((r) => r.title).filter(Boolean).join(', ')}
													</div>
												)}
											</div>
											<div className="item-actions">
												<label className="item-aisle" title="Changer de rayon">
													<i className="pi pi-arrow-right-arrow-left" aria-hidden="true"></i>
													<select
														value={chosenAisle(item) ?? ''}
														onChange={(e) => handleChangeAisle(item, e.target.value)}
														aria-label={`Rayon de ${item.name}`}
													>
														<option value="">
															Automatique : {AISLES.find((a) => a.id === defaultAisle(item))?.label}
														</option>
														{AISLES.map((a) => (
															<option key={a.id} value={a.id}>{a.label}</option>
														))}
													</select>
												</label>
												<Button
													icon="pi pi-trash"
													onClick={() => handleDeleteItem(item)}
													className="p-button-text p-button-danger"
													tooltip="Supprimer"
													tooltipOptions={{ position: 'top' }}
												/>
											</div>
										</div>
									))}
								</div>
							</section>
						))}
					</div>
				)}

				{/* Dialog pour ajouter un élément */}
				<Dialog
					header="Ajouter un élément"
					visible={showAddDialog}
					style={{ width: '90vw', maxWidth: '500px' }}
					onHide={() => {
						setShowAddDialog(false);
						setNewItemName('');
						setNewItemQuantity('');
						setNewItemUnit('');
					}}
					footer={
						<div>
							<Button
								label="Annuler"
								icon="pi pi-times"
								onClick={() => {
									setShowAddDialog(false);
									setNewItemName('');
									setNewItemQuantity('');
									setNewItemUnit('');
								}}
								className="p-button-text"
							/>
							<Button
								label="Ajouter"
								icon="pi pi-check"
								onClick={handleAddItem}
								className="p-button-primary"
							/>
						</div>
					}
				>
					<div className="add-item-form">
						<div className="form-field">
							<label htmlFor="item-name">Nom de l'ingrédient *</label>
							<InputText
								id="item-name"
								value={newItemName}
								onChange={(e) => setNewItemName(e.target.value)}
								placeholder="ex: Farine"
								autoFocus
								onKeyPress={(e) => {
									if (e.key === 'Enter') {
										handleAddItem();
									}
								}}
							/>
						</div>
						<div className="form-row">
							<div className="form-field">
								<label htmlFor="item-quantity">Quantité</label>
								<InputText
									id="item-quantity"
									value={newItemQuantity}
									onChange={(e) => setNewItemQuantity(e.target.value)}
									placeholder="ex: 500"
								/>
							</div>
							<div className="form-field">
								<label htmlFor="item-unit">Unité</label>
								<InputText
									id="item-unit"
									value={newItemUnit}
									onChange={(e) => setNewItemUnit(e.target.value)}
									placeholder="ex: g, ml, cuillères"
								/>
							</div>
						</div>
					</div>
				</Dialog>
			</div>
		</RequireEmailVerification>
	);
}
