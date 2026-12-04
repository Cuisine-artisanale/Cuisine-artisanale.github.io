"use client";
import React, { useEffect, useState } from 'react';
import { DEPARTEMENT_NAMES } from '@/constants/departements';
import './RecetteDesc.css';
import VideoEmbed from '@/components/ui/VideoEmbed/VideoEmbed';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { fridgeItemFor, isPantryIngredient } from '@/lib/utils/fridge';
import FridgeMatch from './FridgeMatch';
import { formatAmount, isConvertibleToMetric, resolveUnit, type UnitDef } from '@/lib/utils/units';
import { useUnitPreference } from '@/hooks/useUnitPreference';
import { revalidateRecipe } from '@/lib/utils/revalidate-recipe';
import { useUnits } from '@/hooks/useUnits';
import { loadFirestore } from '@/lib/config/firestore-lazy';
import { Button } from 'primereact/button';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { trackEvent, trackRecipeView } from '@/lib/analytics/track';
import type { Recipe, Ingredient } from '@/types';
import type { RecipeReview, SimilarRecipe } from '@/lib/server/recipes';
import AddIngredientsDialog from './AddIngredientsDialog';
import RecipeReviews from './RecipeReviews';
import RecipeGallery from './RecipeGallery';
import SimilarRecipes from './SimilarRecipes';
import RecipeActions from './RecipeActions';

// Chargé uniquement à l'ouverture du mode cuisine
const CookingMode = dynamic(() => import('@/components/features/CookingMode/CookingMode'), { ssr: false });

/** Durée lisible : 45 → « 45 min », 90 → « 1 h 30 ». */
function formatDuration(minutes: number): string {
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
}

interface RecetteDescProps {
	/** Recette chargée côté serveur (premier rendu complet, SEO) */
	initialRecipe?: Recipe;
	/** Catalogue d'unités chargé côté serveur */
	initialUnits?: UnitDef[];
	/** Pseudo public de l'auteur */
	authorName?: string | null;
	/** Compteur de likes stocké sur la recette */
	initialLikesCount?: number;
	initialReviews?: RecipeReview[];
	similarRecipes?: SimilarRecipe[];
	/** Région du département d'origine (lien vers /regions/{slug}) et chemin de la page du département */
	region?: { slug: string; nom: string; departementPath?: string } | null;
	/**
	 * Recette du carnet privé de l'utilisateur : pas de like, d'avis, de partage ni de recettes
	 * similaires ; la liste de courses s'ouvre directement. `onRemove` la retire du carnet.
	 */
	notebook?: { onRemove: () => Promise<void> } | null;
}

const RecetteDesc: React.FC<RecetteDescProps> = ({
	initialRecipe,
	initialUnits,
	authorName = null,
	initialLikesCount = 0,
	initialReviews = [],
	similarRecipes = [],
	region = null,
	notebook = null,
}) => {
	// Toutes les données d'affichage viennent du serveur : aucun appel Firestore au chargement
	// pour un visiteur anonyme (le SDK n'est téléchargé qu'à la connexion ou à la première action).
	const recette: Recipe | null = initialRecipe ?? null;
	const id = recette?.id ?? null;
	const isPrivate = Boolean(notebook);
	const router = useRouter();
	const {role, user} = useAuth();
	const { showToast } = useToast();
	const departements = DEPARTEMENT_NAMES;

	const [reviews, setReviews] = useState<RecipeReview[]>(initialReviews);
	// Ingrédients proposés dans « Ajouter à la liste de course » ; null : fenêtre fermée
	const [dialogIngredients, setDialogIngredients] = useState<Ingredient[] | null>(null);
	// Frigo lu à l'affichage (connecté) : « Vous avez déjà 4 ingrédients sur 6 »
	const [myFridge, setMyFridge] = useState<string[]>([]);
	useEffect(() => {
		if (!user) {
			setMyFridge([]);
			return;
		}
		let cancelled = false;
		import('@/lib/services/fridge.service')
			.then(({ getCurrentFridge }) => getCurrentFridge(user.uid))
			.then((fridge) => { if (!cancelled) setMyFridge(fridge); })
			.catch((error) => console.error('Frigo non lu :', error));
		return () => { cancelled = true; };
	}, [user]);

	// ---- Ajustement des portions ----
	// Avec un nombre de personnes renseigné : on choisit le nombre de personnes.
	// Sinon : on choisit un multiplicateur (×0,5, ×1, ×1,5…).
	const baseServings = recette?.servings && recette.servings > 0 ? recette.servings : null;
	const [servings, setServings] = useState<number | null>(baseServings);
	const [multiplier, setMultiplier] = useState<number>(1);

	useEffect(() => {
		setServings(baseServings);
		setMultiplier(1);
	}, [baseServings, recette?.id]);

	const factor = baseServings && servings ? servings / baseServings : multiplier;
	const { index: unitIndex } = useUnits(initialUnits);
	/** Quantité + unité ajustées au nombre de personnes, avec conversion (1 500 g → 1,5 kg) */
	// Préférence d'unités de l'appareil : unités de la recette, ou tout en g / ml
	const { preference: unitPreference, setPreference: setUnitPreference } = useUnitPreference();
	const metric = unitPreference === 'metric';
	// Le choix n'est proposé que si la recette contient une unité convertible (cuillère, tasse, verre…)
	const hasConvertibleUnits = Boolean(
		recette?.recipeParts.some((part) =>
			part.ingredients.some((ing) => isConvertibleToMetric(resolveUnit(unitIndex, ing.unitId, ing.unit)))
		)
	);
	const amount = (ing: Ingredient) => formatAmount(ing.quantity, unitIndex, { unit: ing.unit, unitId: ing.unitId, factor, metric });

	const changeServings = (delta: number) => {
		if (baseServings) {
			setServings((current) => Math.min(50, Math.max(1, (current ?? baseServings) + delta)));
		} else {
			setMultiplier((current) => Math.min(10, Math.max(0.5, Math.round((current + delta * 0.5) * 2) / 2)));
		}
	};

	const resetServings = () => {
		setServings(baseServings);
		setMultiplier(1);
	};

	const servingsLabel = baseServings
		? `${servings ?? baseServings} personne${(servings ?? baseServings) > 1 ? 's' : ''}`
		: `×${multiplier.toLocaleString('fr-FR')}`;
	const [cookingMode, setCookingMode] = useState(false);
	// La fiche est en cache côté serveur : on la fait régénérer après chaque action qui la modifie
	const refreshCache = () => revalidateRecipe({ id: recette?.id, url: recette?.url });
	const hasSteps = Boolean(recette?.recipeParts.some((p) => p.steps.some((s) => s && s.trim())));

	// Vue de la fiche (une par session) : nourrit le classement par popularité de la liste
	useEffect(() => {
		if (id && !isPrivate) trackRecipeView(id);
	}, [id, isPrivate]);

	// Les données structurées (JSON-LD) sont générées côté serveur dans app/recettes/[slug]/page.tsx

	const handleDelete = async () => {
		if (!id) return;
		try {
			const { db, doc, deleteDoc } = await loadFirestore();
			await deleteDoc(doc(db, "recipes", id));
			showToast({
				severity: 'success',
				summary: 'Succès',
				detail: 'Recette supprimée avec succès'
			});
			// Recette supprimée : elle doit aussi disparaître des listes en cache
			revalidateRecipe({ id: recette?.id, url: recette?.url }, { lists: true });
			router.push('/recettes');
		} catch (error) {
			console.error("Erreur lors de la suppression de la recette :", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Erreur lors de la suppression de la recette'
			});
		}
	};

	const confirmRemoveFromNotebook = () => {
		confirmDialog({
			message: 'Retirer cette recette de votre carnet ?',
			header: 'Retirer du carnet',
			icon: 'pi pi-exclamation-triangle',
			acceptLabel: 'Retirer',
			rejectLabel: 'Annuler',
			accept: async () => {
				try {
					await notebook?.onRemove();
				} catch (error) {
					console.error('Erreur lors du retrait du carnet :', error);
					showToast({
						severity: 'error',
						summary: 'Erreur',
						detail: 'Impossible de retirer la recette du carnet'
					});
				}
			},
			reject: () => {}
		});
	};

	// Recette du carnet : la liste de courses se remplit sans passer par « À faire »
	const openShoppingDialog = () => {
		if (!recette) return;
		setDialogIngredients(recette.recipeParts.flatMap((part) => part.ingredients));
	};

	const confirmDelete = () => {
		confirmDialog({
			message: 'Êtes-vous sûr de vouloir supprimer cette recette ?',
			header: 'Confirmation de suppression',
			icon: 'pi pi-exclamation-triangle',
			accept: handleDelete,
			reject: () => {}
		});
	};

	/** Recette telle qu'exportée en PDF ou imprimée : quantités ajustées au nombre de personnes choisi */
	const exportData = (r: Recipe) => ({
		title: factor !== 1 ? `${r.title} (${servingsLabel})` : r.title,
		type: r.type,
		preparationTime: r.preparationTime,
		cookingTime: r.cookingTime,
		position: r.position,
		departementName: departements.get(r.position),
		recipeParts: r.recipeParts.map(part => ({
			title: part.title,
			ingredients: part.ingredients.map(ing => ({
				name: ing.name,
				quantity: amount(ing).quantity,
				unit: amount(ing).unit
			})),
			steps: part.steps
		})),
		images: r.images
	});

	const averageRating = reviews.length > 0 ?(reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviews.length).toFixed(1) : null;

	return (
	<>
		<div className="RecetteDesc">
			<ConfirmDialog />
			<div className="recipe-topbar">
				<button type="button" className="recipe-back" onClick={() => router.back()}>
					<span className="pi pi-arrow-left" aria-hidden="true"></span>
					Retour
				</button>
				{isPrivate && (
					<div className="recipe-admin">
						<button type="button" className="recipe-action" onClick={() => router.push(`/recettes/edit?id=${encodeURIComponent(id ?? '')}&source=carnet`)}>
							<span className="pi pi-pencil" aria-hidden="true"></span>
							Modifier
						</button>
						<button type="button" className="recipe-action is-danger" onClick={confirmRemoveFromNotebook}>
							<span className="pi pi-trash" aria-hidden="true"></span>
							Retirer du carnet
						</button>
					</div>
				)}
				{!isPrivate && role === 'admin' && (
					<div className="recipe-admin">
						<button type="button" className="recipe-action" onClick={() => router.push(`/recettes/edit?id=${id}`)}>
							<span className="pi pi-pencil" aria-hidden="true"></span>
							Modifier
						</button>
						<button type="button" className="recipe-action is-danger" onClick={confirmDelete}>
							<span className="pi pi-trash" aria-hidden="true"></span>
							Supprimer
						</button>
					</div>
				)}
			</div>

			{recette && (
				<header className={`recipe-hero${recette.images && recette.images.length > 0 ? '' : ' has-no-image'}`}>
					{recette.images && recette.images.length > 0 && (
						<RecipeGallery images={recette.images} title={recette.title} imageCredit={recette.imageCredit} />
					)}

					<div className="recipe-hero-body">
						{recette.type && <span className="recipe-hero-type">{recette.type}</span>}
						<h1 className="recipe-hero-title">{recette.title}</h1>

						<p className="recipe-hero-meta">
							{recette.createdBy && authorName && (
								<span>
									Par <Link href={`/profil?id=${recette.createdBy}`} className="creator-link">{authorName}</Link>
								</span>
							)}
							{isPrivate ? (
								<span>
									<span className="pi pi-lock" aria-hidden="true"></span> Recette de votre carnet, visible par vous seul
								</span>
							) : (
							<a href="#avis" className="recipe-hero-rating">
								{averageRating ? (
									<>
										<span className="pi pi-star-fill" aria-hidden="true"></span>
										{averageRating.replace('.', ',')} / 5 · {reviews.length} avis
									</>
								) : (
									<>
										<span className="pi pi-star" aria-hidden="true"></span>
										Donner le premier avis
									</>
								)}
							</a>
							)}
						</p>

						<ul className="recipe-facts">
							{recette.preparationTime > 0 && (
								<li>
									<span className="pi pi-clock" aria-hidden="true"></span>
									<span><small>Préparation</small>{formatDuration(recette.preparationTime)}</span>
								</li>
							)}
							{recette.cookingTime > 0 && (
								<li>
									<span className="pi pi-hourglass" aria-hidden="true"></span>
									<span><small>Cuisson</small>{formatDuration(recette.cookingTime)}</span>
								</li>
							)}
							{baseServings && (
								<li>
									<span className="pi pi-users" aria-hidden="true"></span>
									<span><small>Pour</small>{baseServings} personne{baseServings > 1 ? 's' : ''}</span>
								</li>
							)}
							{/* Recette sans département (position « none ») : rien n'est affiché */}
							{recette.position && departements.get(recette.position) && (
								<li>
									<span className="pi pi-map-marker" aria-hidden="true"></span>
									<span>
										<small>Origine</small>
										{region?.departementPath ? (
											<Link href={region.departementPath} className="creator-link">{departements.get(recette.position)}</Link>
										) : (
											departements.get(recette.position)
										)}
										{region && (
											<>, <Link href={`/regions/${region.slug}`} className="creator-link">{region.nom}</Link></>
										)}
									</span>
								</li>
							)}
						</ul>

						<RecipeActions
							recette={recette}
							isPrivate={isPrivate}
							initialLikesCount={initialLikesCount}
							exportData={exportData}
							refreshCache={refreshCache}
							onOpenShoppingList={setDialogIngredients}
						/>
					</div>
				</header>
			)}

			<div className="recipe-body">
				<div className="recipe-tools">
				{recette && recette.recipeParts.some((p) => p.ingredients.length > 0) && (
				<div className="recette-desc-servings" role="group" aria-label="Ajuster les quantités">
					<span className="recette-desc-servings-label">
						<i className="pi pi-users" aria-hidden="true"></i>
						{baseServings ? 'Pour' : 'Quantités'}
					</span>
					<Button
						icon="pi pi-minus"
						rounded
						text
						aria-label={baseServings ? 'Une personne de moins' : 'Diminuer les quantités'}
						onClick={() => changeServings(-1)}
						disabled={baseServings ? (servings ?? baseServings) <= 1 : multiplier <= 0.5}
					/>
					<strong className="recette-desc-servings-value" aria-live="polite">{servingsLabel}</strong>
					<Button
						icon="pi pi-plus"
						rounded
						text
						aria-label={baseServings ? 'Une personne de plus' : 'Augmenter les quantités'}
						onClick={() => changeServings(1)}
						disabled={baseServings ? (servings ?? baseServings) >= 50 : multiplier >= 10}
					/>
					{factor !== 1 && (
						<Button label="Réinitialiser" text size="small" className="recette-desc-servings-reset" onClick={resetServings} />
					)}
				</div>
				)}
				{hasConvertibleUnits && (
				<div className="recette-desc-units" role="group" aria-label="Unités affichées">
					<span className="recette-desc-units-label">
						<i className="pi pi-calculator" aria-hidden="true"></i>
						Unités
					</span>
					<button
						type="button"
						className={`recette-desc-units-option${!metric ? ' is-active' : ''}`}
						aria-pressed={!metric}
						onClick={() => setUnitPreference('recipe')}
					>
						De la recette
					</button>
					<button
						type="button"
						className={`recette-desc-units-option${metric ? ' is-active' : ''}`}
						aria-pressed={metric}
						onClick={() => setUnitPreference('metric')}
					>
						Métriques (g, ml)
					</button>
				</div>
				)}
				{hasSteps && (
				<div className="recette-desc-cooking">
					<Button
						label="Mode cuisine"
						icon="pi pi-play"
						className="recette-desc-cooking-button"
						onClick={() => setCookingMode(true)}
					/>
					<span className="recette-desc-cooking-hint">Les étapes en grand, une par une, écran toujours allumé</span>
				</div>
				)}
				</div>
				{recette && user && (
					<FridgeMatch recipeParts={recette.recipeParts} fridge={myFridge} onAddMissing={() => { trackEvent('recipe_missing_to_list'); openShoppingDialog(); }} />
				)}
				{recette?.recipeParts.map((part, index) => (
				<section key={index} className="recipe-part">
					{/* Recette en une seule partie : son titre répète celui de la recette */}
					{(recette.recipeParts.length > 1 || part.title !== recette.title) && part.title && <h2>{part.title}</h2>}
					<div className="recipe-part-columns">
						{part.ingredients.length > 0 && (
						<div className="recipe-ingredients">
							<h3>Ingrédients</h3>
							<ul>
							{part.ingredients.map((ingredient, idx) => {
								const formatted = amount(ingredient);
								const changed = factor !== 1 || (metric && formatted.unitId !== resolveUnit(unitIndex, ingredient.unitId, ingredient.unit)?.id);
								return (
									<li key={idx}>
										<span className="recipe-ingredient-name">
											{ingredient.name}
											{!isPantryIngredient(ingredient.name) && fridgeItemFor(myFridge, ingredient.name) && (
												<span className="recipe-ingredient-in-fridge" title="Dans votre frigo">
													<span className="pi pi-check" aria-hidden="true"></span>
													<span className="sr-only">dans votre frigo</span>
												</span>
											)}
										</span>
										{formatted.text && (
											<span className={`recipe-ingredient-amount${changed ? ' recette-desc-quantity-scaled' : ''}`}>{formatted.text}</span>
										)}
									</li>
								);
							})}
							</ul>
						</div>
						)}

						<div className="recipe-steps">
							<h3>Préparation</h3>
							<ol>
							{part.steps.map((step, idx) => (
								<li key={idx}><p>{step}</p></li>
							))}
							</ol>
						</div>
					</div>
				</section>
				))}

				{recette?.video && (
				<section className="recipe-part recipe-video">
					<h2>En vidéo</h2>
					<VideoEmbed url={recette.video} />
				</section>
				)}
			</div>
			{!isPrivate && (
			<>
			<RecipeReviews recipeId={id} reviews={reviews} setReviews={setReviews} refreshCache={refreshCache} />

			<SimilarRecipes similarRecipes={similarRecipes} />
			</>
			)}
		</div>

		{cookingMode && recette && (
			<CookingMode
				title={recette.title}
				servingsLabel={baseServings || factor !== 1 ? servingsLabel : undefined}
				parts={recette.recipeParts.map((part) => ({
					title: part.title,
					steps: part.steps,
					ingredients: part.ingredients.map((ing) => ({ name: ing.name, amount: amount(ing).text })),
				}))}
				onClose={() => setCookingMode(false)}
			/>
		)}

		{user && recette && (
			<AddIngredientsDialog
				recette={recette}
				userId={user.uid}
				ingredients={dialogIngredients}
				amount={amount}
				onClose={() => setDialogIngredients(null)}
			/>
		)}
	</>
	);
};

export default RecetteDesc;
