"use client";
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Dialog } from 'primereact/dialog';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import { db } from '@/lib/config/firebase';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { useUnits } from '@/hooks/useUnits';
import RequireEmailVerification from '@/components/ui/RequireEmailVerification/RequireEmailVerification';
import Recette from '@/components/features/Recette/Recette';
import {
	cleanCollectionName,
	deleteCollection,
	getCollection,
	isTodoCollection,
	renameCollection,
	setRecipeDay,
	setRecipeInCollection,
	setRecipePortions
} from '@/lib/services/collections.service';
import { getRecipeUrl } from '@/lib/utils/recipe-url';
import { addIngredientsToShoppingList, getRecipeIdsOnShoppingList } from '@/lib/services/shopping.service';
import { getRecipeStats } from '@/lib/utils/recipe-stats';
import { formatAmount } from '@/lib/utils/units';
import { getIngredientOverview } from '@/lib/utils/shared-ingredients';
import { fridgeItemFor } from '@/lib/utils/fridge';
import { trackEvent } from '@/lib/analytics/track';
import {
	baseServingsOf,
	MAX_SERVINGS,
	portionsFactor,
	portionsLabel,
	portionsOf,
	stepPortions
} from '@/lib/utils/portions';
import { COLLECTION_MAX_RECIPES, COLLECTION_NAME_MAX, WEEK_DAYS, type RecipeCollection } from '@/types/collection.types';
import type { Recipe } from '@/types';
import type { CollectionSuggestion } from '@/lib/server/collection-suggestions';
import '../collections.css';

type State =
	| { status: 'loading' }
	| { status: 'missing' }
	| { status: 'error' }
	| { status: 'ready'; collection: RecipeCollection; recipes: Recipe[] };

/** Détail d'une collection : ses recettes, leurs ingrédients communs et l'ajout à la liste de course. */
export default function CollectionDetailPage() {
	const params = useParams<{ id: string }>();
	const collectionId = params?.id || '';
	const router = useRouter();
	const { user } = useAuth();
	const { showToast } = useToast();
	const { index } = useUnits();
	const uid = user?.uid;
	const [state, setState] = useState<State>({ status: 'loading' });
	const [editingName, setEditingName] = useState<string | null>(null);
	const [addingToList, setAddingToList] = useState(false);
	/** Choix à faire quand des recettes de la collection sont déjà sur la liste de course */
	const [pendingAdd, setPendingAdd] = useState<{ already: Recipe[]; missing: Recipe[] } | null>(null);
	// Ingrédients déjà au frigo : les ajouter quand même à la liste ?
	const [fridgeCheck, setFridgeCheck] = useState<{ recipes: Recipe[]; inFridge: string[] } | null>(null);
	const [suggestions, setSuggestions] = useState<CollectionSuggestion[] | null>(null);
	const [addingSuggestionId, setAddingSuggestionId] = useState<string | null>(null);
	/** « Pour combien de personnes ? » : appliqué d'un coup aux recettes qui indiquent un nombre de personnes */
	const [household, setHousehold] = useState(2);

	useEffect(() => {
		if (!uid || !collectionId) return;
		let cancelled = false;

		(async () => {
			try {
				const found = await getCollection(uid, collectionId);
				if (!found) {
					if (!cancelled) setState({ status: 'missing' });
					return;
				}
				// Une recette supprimée ou dépubliée depuis son ajout est simplement ignorée
				const snapshots = await Promise.all(found.recipeIds.map((id) => getDoc(doc(db, 'recipes', id)).catch(() => null)));
				const recipes = snapshots
					.filter((s) => s?.exists())
					.map((s) => ({ ...(s!.data() as Recipe), id: s!.id }));
				if (!cancelled) setState({ status: 'ready', collection: found, recipes });
			} catch (error) {
				console.error('Collection indisponible :', error);
				if (!cancelled) setState({ status: 'error' });
			}
		})();

		return () => { cancelled = true; };
	}, [uid, collectionId]);

	const recipes = state.status === 'ready' ? state.recipes : null;
	const portions = state.status === 'ready' ? state.collection.portions : undefined;
	const overview = useMemo(
		() => (recipes ? getIngredientOverview(recipes, index, (r) => portionsFactor(r, portions?.[r.id])) : null),
		[recipes, index, portions]
	);

	// Suggestions recalculées à chaque ajout ou retrait de recette
	const recipeIdsKey = recipes ? recipes.map((r) => r.id).join(',') : '';
	useEffect(() => {
		if (!recipeIdsKey) {
			setSuggestions(recipes ? [] : null);
			return;
		}
		let cancelled = false;
		fetch(`/api/collections/suggestions?ids=${encodeURIComponent(recipeIdsKey)}`)
			.then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
			.then((data: { suggestions: CollectionSuggestion[] }) => { if (!cancelled) setSuggestions(data.suggestions); })
			.catch((error) => {
				console.error('Suggestions indisponibles :', error);
				if (!cancelled) setSuggestions([]);
			});
		return () => { cancelled = true; };
		// eslint-disable-next-line react-hooks/exhaustive-deps -- seule la liste des identifiants compte
	}, [recipeIdsKey]);

	if (state.status === 'loading') {
		return (
			<RequireEmailVerification>
				<p className="collections-status collections-page">
					<i className="pi pi-spin pi-spinner" aria-hidden="true"></i> Chargement de la collection…
				</p>
			</RequireEmailVerification>
		);
	}

	if (state.status !== 'ready') {
		return (
			<RequireEmailVerification>
				<div className="collections-page">
					<div className="error-message">
						<i className="pi pi-exclamation-triangle" aria-hidden="true"></i>
						<span>
							{state.status === 'missing' ? 'Cette collection n\'existe pas ou a été supprimée.' : 'Erreur lors du chargement de la collection.'}
						</span>
					</div>
					<Link href="/account/collections" className="collections-back">
						<i className="pi pi-arrow-left" aria-hidden="true"></i> Mes collections
					</Link>
				</div>
			</RequireEmailVerification>
		);
	}

	const { collection } = state;

	const updateCollection = (changes: Partial<RecipeCollection>, nextRecipes = state.recipes) => {
		setState({ status: 'ready', collection: { ...collection, ...changes }, recipes: nextRecipes });
	};

	const handleRename = async (event: React.FormEvent) => {
		event.preventDefault();
		const name = cleanCollectionName(editingName || '');
		if (!uid || !name) return;
		try {
			await renameCollection(uid, collection.id, name);
			updateCollection({ name });
			setEditingName(null);
		} catch (error) {
			console.error('Collection non renommée :', error);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de renommer la collection' });
		}
	};

	const handleDelete = () => {
		confirmDialog({
			message: `Supprimer la collection « ${collection.name} » ? Les recettes elles-mêmes ne sont pas supprimées.`,
			header: 'Supprimer la collection',
			icon: 'pi pi-exclamation-triangle',
			acceptLabel: 'Supprimer',
			rejectLabel: 'Annuler',
			acceptClassName: 'p-button-danger',
			accept: async () => {
				if (!uid) return;
				try {
					await deleteCollection(uid, collection.id);
					router.push('/account/collections');
				} catch (error) {
					console.error('Collection non supprimée :', error);
					showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de supprimer la collection' });
				}
			}
		});
	};

	const handleRemoveRecipe = async (recipeId: string) => {
		if (!uid) return;
		try {
			await setRecipeInCollection(uid, collection.id, recipeId, false);
			updateCollection(
				{ recipeIds: collection.recipeIds.filter((id) => id !== recipeId) },
				state.recipes.filter((r) => r.id !== recipeId)
			);
		} catch (error) {
			console.error('Recette non retirée :', error);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de retirer la recette' });
		}
	};

	/** Enregistre de nouvelles portions (affichées tout de suite, annulées si l'écriture échoue) */
	const savePortions = async (changes: Record<string, number | null>) => {
		if (!uid) return;
		const previous = collection.portions || {};
		const next = { ...previous };
		for (const [recipeId, value] of Object.entries(changes)) {
			if (value === null) delete next[recipeId];
			else next[recipeId] = value;
		}
		updateCollection({ portions: next });
		try {
			await setRecipePortions(uid, collection.id, changes);
		} catch (error) {
			console.error('Portions non enregistrées :', error);
			updateCollection({ portions: previous });
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible d\'enregistrer les portions' });
		}
	};

	const handleChangePortions = (recipe: Recipe, delta: number) => {
		const value = stepPortions(recipe, portionsOf(recipe, collection.portions?.[recipe.id]), delta);
		// Retour aux quantités d'origine : rien à stocker
		savePortions({ [recipe.id]: value === (baseServingsOf(recipe) ?? 1) ? null : value });
	};

	/** Change le jour prévu (affiché tout de suite, annulé si l'écriture échoue) */
	const handleChangeDay = async (recipeId: string, day: number | null) => {
		if (!uid) return;
		const previous = collection.plan || {};
		const next = { ...previous };
		if (day === null) delete next[recipeId];
		else next[recipeId] = day;
		updateCollection({ plan: next });
		try {
			await setRecipeDay(uid, collection.id, recipeId, day);
		} catch (error) {
			console.error('Jour non enregistré :', error);
			updateCollection({ plan: previous });
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible d\'enregistrer le jour prévu' });
		}
	};

	const handleApplyHousehold = () => {
		const changes: Record<string, number | null> = {};
		for (const recipe of state.recipes) {
			const base = baseServingsOf(recipe);
			if (base) changes[recipe.id] = household === base ? null : household;
		}
		if (Object.keys(changes).length > 0) savePortions(changes);
	};

	const handleAddSuggestion = async (recipeId: string) => {
		if (!uid) return;
		if (collection.recipeIds.length >= COLLECTION_MAX_RECIPES) {
			showToast({
				severity: 'warn',
				summary: 'Collection pleine',
				detail: `Une collection contient au plus ${COLLECTION_MAX_RECIPES} recettes`
			});
			return;
		}
		setAddingSuggestionId(recipeId);
		try {
			const [, snapshot] = await Promise.all([
				setRecipeInCollection(uid, collection.id, recipeId, true),
				getDoc(doc(db, 'recipes', recipeId))
			]);
			const added = snapshot.exists() ? [{ ...(snapshot.data() as Recipe), id: snapshot.id }] : [];
			updateCollection({ recipeIds: [...collection.recipeIds, recipeId] }, [...state.recipes, ...added]);
		} catch (error) {
			console.error('Suggestion non ajoutée :', error);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible d\'ajouter la recette' });
		} finally {
			setAddingSuggestionId(null);
		}
	};

	/**
	 * Ajoute à la liste de course les ingrédients des recettes données ; si certains sont déjà
	 * au frigo, on demande d'abord s'il faut les ajouter quand même.
	 */
	const addRecipesToShoppingList = async (toAdd: Recipe[]) => {
		if (!uid || toAdd.length === 0) return;
		setAddingToList(true);
		let fridge: string[] = [];
		try {
			const { getCurrentFridge } = await import('@/lib/services/fridge.service');
			fridge = await getCurrentFridge(uid);
		} catch (error) {
			// Frigo illisible : on ajoute tout, comme avant
			console.error('Frigo non lu :', error);
		}
		const inFridge = [...new Set(toAdd
			.flatMap((recipe) => recipe.recipeParts.flatMap((part) => part.ingredients))
			.map((ing) => fridgeItemFor(fridge, ing.name))
			.filter((name): name is string => Boolean(name)))];
		if (inFridge.length > 0) {
			setAddingToList(false);
			setFridgeCheck({ recipes: toAdd, inFridge });
			return;
		}
		await addIngredientsOf(toAdd, []);
	};

	/** Ajoute les ingrédients des recettes, sauf ceux couverts par les articles du frigo donnés */
	const addIngredientsOf = async (toAdd: Recipe[], skipFridge: string[]) => {
		if (!uid) return;
		setAddingToList(true);
		try {
			// Une recette après l'autre : chaque ajout relit la liste pour additionner les quantités communes
			for (const recipe of toAdd) {
				// Quantités ajustées aux portions choisies (comme depuis la fiche recette)
				const factor = portionsFactor(recipe, collection.portions?.[recipe.id]);
				const ingredients = recipe.recipeParts.flatMap((part) => part.ingredients)
					.filter((ing) => !fridgeItemFor(skipFridge, ing.name))
					.map((ing) => {
						const a = formatAmount(ing.quantity, index, { unit: ing.unit, unitId: ing.unitId, factor });
						return { ...ing, quantity: a.quantity, unit: a.unit, ...(a.unitId ? { unitId: a.unitId } : {}) };
					});
				if (ingredients.length > 0) {
					await addIngredientsToShoppingList(uid, ingredients, recipe.id, recipe.title);
				}
			}
			trackEvent('list_add');
			showToast({
				severity: 'success',
				summary: 'Liste de course',
				detail: (toAdd.length === 1
					? `Les ingrédients de « ${toAdd[0].title} » ont été ajoutés`
					: `Les ingrédients de ${toAdd.length} recettes ont été ajoutés`)
					+ (skipFridge.length > 0 ? `, sauf ce qui est déjà au frigo : ${skipFridge.join(', ')}` : '')
			});
		} catch (error) {
			console.error('Ingrédients non ajoutés :', error);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible d\'ajouter les ingrédients à la liste de course' });
		} finally {
			setAddingToList(false);
		}
	};

	/**
	 * « Tout ajouter » : si des recettes ont encore des articles non cochés sur la liste,
	 * les ajouter une 2e fois doublerait leurs quantités. On demande alors quoi faire.
	 */
	const handleAddAllToShoppingList = async () => {
		if (!uid) return;
		const withIngredients = state.recipes.filter((r) => r.recipeParts?.some((p) => p.ingredients.length > 0));
		setAddingToList(true);
		let onList: Set<string>;
		try {
			onList = await getRecipeIdsOnShoppingList(uid);
		} catch (error) {
			console.error('Liste de course indisponible :', error);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de lire la liste de course' });
			setAddingToList(false);
			return;
		}
		setAddingToList(false);

		const already = withIngredients.filter((r) => onList.has(r.id));
		if (already.length === 0) {
			await addRecipesToShoppingList(withIngredients);
		} else {
			setPendingAdd({ already, missing: withIngredients.filter((r) => !onList.has(r.id)) });
		}
	};

	const hasIngredients = state.recipes.some((r) => r.recipeParts?.some((p) => p.ingredients.length > 0));
	const withServings = state.recipes.filter((r) => baseServingsOf(r)).length;
	const dayOf = (recipeId: string): number | null => {
		const day = collection.plan?.[recipeId];
		return typeof day === 'number' && day >= 0 && day < WEEK_DAYS.length ? day : null;
	};
	const unplanned = state.recipes.filter((r) => dayOf(r.id) === null);

	return (
		<RequireEmailVerification>
			<div className="collections-page">
				<ConfirmDialog />
				<Dialog
					header="Déjà sur votre liste de course"
					visible={pendingAdd !== null}
					onHide={() => setPendingAdd(null)}
					style={{ width: '32rem' }}
					breakpoints={{ '640px': '95vw' }}
					dismissableMask
					footer={pendingAdd && (
						<div className="collection-add-choices">
							<Button label="Annuler" text onClick={() => setPendingAdd(null)} />
							<Button
								label="Tout ajouter quand même"
								outlined
								onClick={() => {
									const { already, missing } = pendingAdd;
									setPendingAdd(null);
									// Ordre de la collection conservé
									const ids = new Set([...already, ...missing].map((r) => r.id));
									addRecipesToShoppingList(state.status === 'ready' ? state.recipes.filter((r) => ids.has(r.id)) : []);
								}}
							/>
							{pendingAdd.missing.length > 0 && (
								<Button
									label={pendingAdd.missing.length === 1 ? 'Ajouter la recette manquante' : `Ajouter les ${pendingAdd.missing.length} recettes manquantes`}
									autoFocus
									onClick={() => {
										const { missing } = pendingAdd;
										setPendingAdd(null);
										addRecipesToShoppingList(missing);
									}}
								/>
							)}
						</div>
					)}
				>
					{pendingAdd && (
						<>
							<p className="collection-add-intro">
								{pendingAdd.already.length === 1 ? 'Les ingrédients de cette recette sont' : 'Les ingrédients de ces recettes sont'} encore
								sur votre liste (articles non cochés). Les ajouter à nouveau doublerait leurs quantités.
							</p>
							<ul className="collection-add-list">
								{pendingAdd.already.map((r) => <li key={r.id}>{r.title}</li>)}
							</ul>
							{pendingAdd.missing.length > 0 && (
								<p className="collection-add-intro">
									Pas encore sur la liste : {pendingAdd.missing.map((r) => r.title).join(', ')}.
								</p>
							)}
						</>
					)}
				</Dialog>
				<Dialog
					header="Déjà dans votre frigo"
					visible={fridgeCheck !== null}
					onHide={() => setFridgeCheck(null)}
					style={{ width: '32rem' }}
					breakpoints={{ '640px': '95vw' }}
					dismissableMask
					footer={fridgeCheck && (
						<div className="collection-add-choices">
							<Button label="Annuler" text onClick={() => setFridgeCheck(null)} />
							<Button
								label="Les ajouter aussi"
								outlined
								onClick={() => {
									const { recipes } = fridgeCheck;
									setFridgeCheck(null);
									addIngredientsOf(recipes, []);
								}}
							/>
							<Button
								label="Ajouter sans eux"
								autoFocus
								onClick={() => {
									const { recipes, inFridge } = fridgeCheck;
									setFridgeCheck(null);
									addIngredientsOf(recipes, inFridge);
								}}
							/>
						</div>
					)}
				>
					{fridgeCheck && (
						<>
							<p className="collection-add-intro">
								Ces ingrédients sont déjà dans votre frigo. Inutile de les racheter, sauf s&apos;il n&apos;en
								reste pas assez :
							</p>
							<ul className="collection-add-list">
								{fridgeCheck.inFridge.map((name) => <li key={name}>{name}</li>)}
							</ul>
						</>
					)}
				</Dialog>
				<Link href="/account/collections" className="collections-back">
					<i className="pi pi-arrow-left" aria-hidden="true"></i> Mes collections
				</Link>

				<div className="collection-detail-header">
					{editingName === null ? (
						<>
							<h2>{collection.name}</h2>
							{!isTodoCollection(collection.id) && (
							<div className="collection-detail-tools">
								<Button
									icon="pi pi-pencil"
									text
									rounded
									aria-label="Renommer la collection"
									onClick={() => setEditingName(collection.name)}
								/>
								<Button
									icon="pi pi-trash"
									text
									rounded
									severity="danger"
									aria-label="Supprimer la collection"
									onClick={handleDelete}
								/>
							</div>
							)}
						</>
					) : (
						<form className="collections-new" onSubmit={handleRename}>
							<InputText
								value={editingName}
								onChange={(e) => setEditingName(e.target.value)}
								aria-label="Nom de la collection"
								maxLength={COLLECTION_NAME_MAX}
								autoFocus
							/>
							<Button type="submit" label="Enregistrer" disabled={!cleanCollectionName(editingName)} />
							<Button type="button" label="Annuler" text onClick={() => setEditingName(null)} />
						</form>
					)}
				</div>

				{state.recipes.length === 0 ? (
					<div className="collections-empty">
						<i className="pi pi-folder-open" aria-hidden="true"></i>
						<h3>Cette collection est vide</h3>
						<p>
							Ajoutez-y des recettes avec le bouton
							{isTodoCollection(collection.id) ? ' « À faire »' : ' « Collection »'} sur la page d&apos;une recette.
						</p>
						<Link href="/recettes" className="collections-explore">Parcourir les recettes</Link>
					</div>
				) : (
					<>
						<section className="collection-week" aria-labelledby="collection-week-title">
							<div className="collection-week-head">
								<h3 id="collection-week-title">Ma semaine</h3>
								<Link href={`/account/collections/${collection.id}/imprimer`} className="collection-week-print">
									<i className="pi pi-print" aria-hidden="true"></i> Imprimer le menu et la liste
								</Link>
							</div>
							{unplanned.length === state.recipes.length ? (
								<p className="collection-week-hint">
									Choisissez un jour sous chaque recette pour organiser vos repas de la semaine.
								</p>
							) : (
								<ol className="collection-week-days">
									{WEEK_DAYS.map((day, i) => {
										const ofDay = state.recipes.filter((r) => dayOf(r.id) === i);
										return (
											<li key={day} className={ofDay.length === 0 ? 'is-empty' : undefined}>
												<span className="collection-week-day">{day}</span>
												{ofDay.length === 0 ? (
													<span className="collection-week-none">—</span>
												) : (
													<ul>
														{ofDay.map((r) => (
															<li key={r.id}>
																<Link href={getRecipeUrl(r)}>{r.title}</Link>
																{portionsFactor(r, collection.portions?.[r.id]) !== 1 && (
																	<span className="collection-week-portions">
																		{portionsLabel(r, portionsOf(r, collection.portions?.[r.id]))}
																	</span>
																)}
															</li>
														))}
													</ul>
												)}
											</li>
										);
									})}
								</ol>
							)}
							{unplanned.length > 0 && unplanned.length < state.recipes.length && (
								<p className="collection-week-hint">
									Pas encore prévu : {unplanned.map((r) => r.title).join(', ')}
								</p>
							)}
						</section>

						{overview && hasIngredients && (
							<section className="collection-ingredients" aria-labelledby="collection-ingredients-title">
								<div className="collection-ingredients-head">
									<div>
										<h3 id="collection-ingredients-title">Ingrédients partagés</h3>
										<p>
											{overview.distinctCount} ingrédient{overview.distinctCount > 1 ? 's' : ''} différent{overview.distinctCount > 1 ? 's' : ''} pour {state.recipes.length} recette{state.recipes.length > 1 ? 's' : ''}
											{overview.shared.length > 0
												? `, dont ${overview.shared.length} utilisé${overview.shared.length > 1 ? 's' : ''} dans plusieurs recettes.`
												: ', aucun en commun pour l\'instant.'}
										</p>
									</div>
									<Button
										label="Tout ajouter à la liste de course"
										icon="pi pi-shopping-cart"
										loading={addingToList}
										onClick={handleAddAllToShoppingList}
									/>
								</div>
								{overview.shared.length > 0 && (
									<ul className="collection-ingredients-list">
										{overview.shared.map((ing) => (
											<li key={ing.name}>
												<span className="collection-ingredient-name">{ing.name}</span>
												{ing.total && (
													<span className="collection-ingredient-total">
														{formatAmount(ing.total.quantity, index, { unitId: ing.total.unitId, unit: ing.total.unit }).text}
													</span>
												)}
												<span className="collection-ingredient-recipes" title={ing.recipeTitles.join(', ')}>
													{ing.recipeTitles.length} recettes
												</span>
											</li>
										))}
									</ul>
								)}
							</section>
						)}

						{withServings > 0 && (
							<div className="collection-household" role="group" aria-label="Nombre de personnes pour toutes les recettes">
								<span className="collection-household-label">
									<i className="pi pi-users" aria-hidden="true"></i> Pour combien de personnes ?
								</span>
								<div className="collection-control">
									<button
										type="button"
										className="collection-step"
										aria-label="Une personne de moins"
										onClick={() => setHousehold((n) => Math.max(1, n - 1))}
										disabled={household <= 1}
									>
										<span className="pi pi-minus" aria-hidden="true"></span>
									</button>
									<strong aria-live="polite">{household} personne{household > 1 ? 's' : ''}</strong>
									<button
										type="button"
										className="collection-step"
										aria-label="Une personne de plus"
										onClick={() => setHousehold((n) => Math.min(MAX_SERVINGS, n + 1))}
										disabled={household >= MAX_SERVINGS}
									>
										<span className="pi pi-plus" aria-hidden="true"></span>
									</button>
								</div>
								<Button
									label={withServings > 1 ? 'Appliquer à toutes les recettes' : 'Appliquer à la recette'}
									size="small"
									outlined
									onClick={handleApplyHousehold}
								/>
							</div>
						)}

						<div className="recipes-grid">
							{state.recipes.map((recipe) => {
								const value = portionsOf(recipe, collection.portions?.[recipe.id]);
								const isBase = baseServingsOf(recipe) !== null;
								const changed = portionsFactor(recipe, collection.portions?.[recipe.id]) !== 1;
								return (
								<div key={recipe.id} className="recipe-card-wrapper">
									<Recette
										recetteId={recipe.id}
										title={recipe.title}
										type={recipe.type}
										images={recipe.images}
										position={recipe.position}
										url={recipe.url}
										stats={getRecipeStats(recipe as unknown as Record<string, unknown>)}
									/>
									<div className="collection-recipe-controls">
										{recipe.recipeParts?.some((p) => p.ingredients.length > 0) && (
											<div className="collection-control" role="group" aria-label={`Portions pour ${recipe.title}`}>
												<i className="pi pi-users" aria-hidden="true"></i>
												<button
													type="button"
													className="collection-step"
													aria-label={isBase ? 'Une personne de moins' : 'Diminuer les quantités'}
													onClick={() => handleChangePortions(recipe, -1)}
													disabled={stepPortions(recipe, value, -1) === value}
												>
													<span className="pi pi-minus" aria-hidden="true"></span>
												</button>
												<span className={`collection-portions-value${changed ? ' is-changed' : ''}`} aria-live="polite">
													{portionsLabel(recipe, value)}
												</span>
												<button
													type="button"
													className="collection-step"
													aria-label={isBase ? 'Une personne de plus' : 'Augmenter les quantités'}
													onClick={() => handleChangePortions(recipe, 1)}
													disabled={stepPortions(recipe, value, 1) === value}
												>
													<span className="pi pi-plus" aria-hidden="true"></span>
												</button>
											</div>
										)}
										<label className="collection-control">
											<i className="pi pi-calendar" aria-hidden="true"></i>
											<span className="sr-only">Jour prévu pour {recipe.title}</span>
											<select
												className="collection-day-select"
												value={dayOf(recipe.id) ?? ''}
												onChange={(e) => handleChangeDay(recipe.id, e.target.value === '' ? null : Number(e.target.value))}
											>
												<option value="">Pas encore prévu</option>
												{WEEK_DAYS.map((day, i) => (
													<option key={day} value={i}>{day}</option>
												))}
											</select>
										</label>
										<button type="button" className="collection-remove" onClick={() => handleRemoveRecipe(recipe.id)}>
											<span className="pi pi-times" aria-hidden="true"></span>
											Retirer de la collection
										</button>
									</div>
								</div>
								);
							})}
						</div>

						{suggestions && suggestions.length > 0 && (
							<section className="collection-suggestions" aria-labelledby="collection-suggestions-title">
								<h3 id="collection-suggestions-title">Avec ce que vous avez déjà</h3>
								<p className="collection-suggestions-intro">
									Ces recettes réutilisent les ingrédients de la collection : peu de choses à acheter en plus.
								</p>
								<div className="recipes-grid">
									{suggestions.map((s) => (
										<div key={s.recetteId} className="recipe-card-wrapper">
											<Recette
												recetteId={s.recetteId}
												title={s.title}
												type={s.type}
												images={s.images}
												position={s.position}
												url={s.url}
												stats={s.stats}
												time={s.time}
											/>
											<p className="collection-suggestion-match">
												<span className="collection-suggestion-missing">
													{s.missingCount === 0
														? 'Rien à acheter en plus'
														: `+${s.missingCount} ingrédient${s.missingCount > 1 ? 's' : ''} à acheter`}
												</span>
												<span className="collection-suggestion-shared">
													Déjà prévu : {s.sharedIngredients.join(', ')}
												</span>
											</p>
											<Button
												label="Ajouter à la collection"
												icon="pi pi-plus"
												size="small"
												outlined
												loading={addingSuggestionId === s.recetteId}
												disabled={addingSuggestionId !== null}
												onClick={() => handleAddSuggestion(s.recetteId)}
											/>
										</div>
									))}
								</div>
							</section>
						)}
					</>
				)}
			</div>
		</RequireEmailVerification>
	);
}
