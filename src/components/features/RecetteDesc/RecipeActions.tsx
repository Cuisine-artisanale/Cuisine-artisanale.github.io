"use client";
import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { loadFirestore } from '@/lib/config/firestore-lazy';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { buildPinterestUrl, shareRecipe } from '@/lib/services/share.service';
import { trackEvent } from '@/lib/analytics/track';
import { exportRecipePDF, printRecipe } from '@/lib/services/export.service';
import type { Recipe, Ingredient, RecipeExportData } from '@/types';
import { TODO_COLLECTION_ID } from '@/types/collection.types';

// Chargé uniquement à l'ouverture de « Ajouter à une collection » (il importe Firestore)
const CollectionPicker = dynamic(() => import('@/components/features/CollectionPicker/CollectionPicker'), { ssr: false });

interface RecipeActionsProps {
	recette: Recipe;
	/** Recette du carnet privé : pas de like, « À faire », collection, partage ni épingle */
	isPrivate: boolean;
	/** Compteur de likes stocké sur la recette */
	initialLikesCount: number;
	/** Recette exportée en PDF ou imprimée, avec les quantités ajustées sur la fiche */
	exportData: (r: Recipe) => RecipeExportData;
	/** Fait régénérer la fiche en cache après un like */
	refreshCache: () => void;
	/** Ouvre « Ajouter les ingrédients à votre liste de course » */
	onOpenShoppingList: (ingredients: Ingredient[]) => void;
}

/** Boutons d'action de la fiche recette : j'aime, à faire, collection, partage, épingle, PDF, impression */
const RecipeActions: React.FC<RecipeActionsProps> = ({ recette, isPrivate, initialLikesCount, exportData, refreshCache, onOpenShoppingList }) => {
	const id = recette.id;
	const { user } = useAuth();
	const userId = user?.uid;
	const { showToast } = useToast();
	const [likesCount, setLikesCount] = useState<number>(initialLikesCount);
	const [hasLiked, setHasLiked] = useState<boolean>(false);
	const [isExporting, setIsExporting] = useState(false);
	const [isInToDo, setIsInToDo] = useState<boolean>(false);
	const [checkingToDo, setCheckingToDo] = useState(false);
	const [showCollectionPicker, setShowCollectionPicker] = useState(false);
	const [todoCheck, setTodoCheck] = useState(0);

	// Vérifier si la recette est dans "à faire"
	useEffect(() => {
		const checkRecipeInToDo = async () => {
			if (!userId || !id || isPrivate) {
				setIsInToDo(false);
				return;
			}
			try {
				const { isRecipeInCollection } = await import('@/lib/services/collections.service');
				const inToDo = await isRecipeInCollection(userId, TODO_COLLECTION_ID, id);
				setIsInToDo(inToDo);
			} catch (error) {
				console.error("Error checking if recipe is in to do:", error);
			}
		};
		checkRecipeInToDo();
		// todoCheck : revérifié à la fermeture de « Ajouter à une collection » (« À faire » y figure)
	}, [userId, id, isPrivate, todoCheck]);

	// Le nombre de likes vient du serveur (compteur de la recette). Firestore n'est chargé
	// que pour un utilisateur connecté, afin de savoir s'il a déjà aimé la recette.
	useEffect(() => {
		if (!id || !userId || isPrivate) {
			setHasLiked(false);
			return;
		}
		let cancelled = false;
		(async () => {
			try {
				const { db, doc, getDoc } = await loadFirestore();
				const likeSnap = await getDoc(doc(db, 'likes', `${userId}_${id}`));
				if (!cancelled) setHasLiked(likeSnap.exists());
			} catch (error) {
				console.error('Erreur lors de la lecture du like :', error);
			}
		})();
		return () => { cancelled = true; };
	}, [id, userId, isPrivate]);

	// Recette du carnet : la liste de courses se remplit sans passer par « À faire »
	const openShoppingDialog = () => {
		onOpenShoppingList(recette.recipeParts.flatMap((part) => part.ingredients));
	};

	const handleLike = async () => {
		if (!userId) {
			showToast({
				severity: 'warn',
				summary: 'Connexion requise',
				detail: 'Vous devez être connecté pour aimer une recette'
			});
			return;
		}
		if (!id) {
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de trouver la recette'
			});
			return;
		}
		try {
			const { toggleLikeRecipes, unlikeRecipes } = await import('@/lib/services/recipe.service');
			if (hasLiked) {
				await unlikeRecipes(id, userId);
				setHasLiked(false);
				setLikesCount((count) => Math.max(0, count - 1));
			} else {
				await toggleLikeRecipes(id, userId);
				setHasLiked(true);
				setLikesCount((count) => count + 1);
			}
			refreshCache();
		} catch (error) {
			console.error("Erreur lors du like:", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Une erreur est survenue lors du like'
			});
		}
	};

	// Ouvre la fenêtre de création d'épingle Pinterest, avec l'image verticale de la recette
	const handlePin = () => {
		if (!recette?.title) return;
		trackEvent('pin_click');
		window.open(
			buildPinterestUrl({
				pageUrl: window.location.origin + window.location.pathname,
				origin: window.location.origin,
				title: recette.title,
				type: recette.type,
				images: recette.images,
			}),
			'_blank',
			'noopener,noreferrer,width=750,height=650'
		);
	};

	const handleShare = async () => {
		if (!recette?.title || !id) {
			showToast({
				severity: 'warn',
				summary: 'Erreur',
				detail: 'Impossible de partager cette recette'
			});
			return;
		}

		try {
			await shareRecipe({
				title: recette.title,
				description: `Découvrez la recette ${recette.title} sur Cuisine Artisanale`,
				recipeId: id,
				imageUrl: recette.images?.[0],
			});

			showToast({
				severity: 'success',
				summary: 'Succès',
				detail: 'Recette partagée ou lien copié !'
			});
		} catch (error) {
			console.error("Erreur lors du partage:", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de partager la recette'
			});
		}
	};

	const handleDownloadPDF = async () => {
		if (!recette) {
			showToast({
				severity: 'warn',
				summary: 'Erreur',
				detail: 'Impossible de télécharger cette recette'
			});
			return;
		}

		setIsExporting(true);
		try {
			await exportRecipePDF(exportData(recette));

			showToast({
				severity: 'success',
				summary: 'Succès',
				detail: 'Recette téléchargée en PDF'
			});
		} catch (error) {
			console.error("Erreur lors du téléchargement:", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de télécharger la recette'
			});
		} finally {
			setIsExporting(false);
		}
	};

	const handlePrintRecipe = () => {
		if (!recette) {
			showToast({
				severity: 'warn',
				summary: 'Erreur',
				detail: 'Impossible d\'imprimer cette recette'
			});
			return;
		}

		try {
			printRecipe(exportData(recette));

			showToast({
				severity: 'success',
				summary: 'Succès',
				detail: 'Ouverture de la fenêtre d\'impression'
			});
		} catch (error) {
			console.error("Erreur lors de l'impression:", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible d\'imprimer la recette'
			});
		}
	};

	const handleAddToToDo = async () => {
		if (!user || !recette || !id) {
			showToast({
				severity: 'warn',
				summary: 'Connexion requise',
				detail: 'Vous devez être connecté pour ajouter une recette à "à faire"'
			});
			return;
		}

		setCheckingToDo(true);
		try {
			const { setRecipeInCollection } = await import('@/lib/services/collections.service');
			await setRecipeInCollection(user.uid, TODO_COLLECTION_ID, id, true);
			setIsInToDo(true);

			// Récupérer tous les ingrédients de la recette
			const allIngredients: Ingredient[] = [];
			recette.recipeParts.forEach(part => {
				allIngredients.push(...part.ingredients);
			});

			if (allIngredients.length > 0) {
				// Ouvrir la modal pour proposer d'ajouter les ingrédients
				onOpenShoppingList(allIngredients);
			} else {
				showToast({
					severity: 'success',
					summary: 'Ajouté',
					detail: 'Recette ajoutée à "à faire"'
				});
			}
		} catch (error) {
			console.error("Error adding recipe to do:", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible d\'ajouter la recette à "à faire"'
			});
		} finally {
			setCheckingToDo(false);
		}
	};

	const handleRemoveFromToDo = async () => {
		if (!user || !id) return;

		try {
			const { setRecipeInCollection } = await import('@/lib/services/collections.service');
			await setRecipeInCollection(user.uid, TODO_COLLECTION_ID, id, false);
			setIsInToDo(false);
			showToast({
				severity: 'success',
				summary: 'Retiré',
				detail: 'Recette retirée de "à faire"'
			});
		} catch (error) {
			console.error("Error removing recipe from to do:", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible de retirer la recette de "à faire"'
			});
		}
	};

	return (
	<>
		<div className="recipe-actions">
			{isPrivate && recette.recipeParts.some((p) => p.ingredients.length > 0) && (
				<button type="button" className="recipe-action" onClick={openShoppingDialog}>
					<span className="pi pi-shopping-cart" aria-hidden="true"></span>
					Liste de courses
				</button>
			)}
			{!isPrivate && (
			<>
			<button
				type="button"
				className={`recipe-action${hasLiked ? ' is-active' : ''}`}
				aria-pressed={hasLiked}
				onClick={handleLike}
			>
				<span className={`pi ${hasLiked ? 'pi-heart-fill' : 'pi-heart'}`} aria-hidden="true"></span>
				J&apos;aime{likesCount > 0 ? ` · ${likesCount}` : ''}
			</button>
			{user && (
				<button
					type="button"
					className={`recipe-action${isInToDo ? ' is-active' : ''}`}
					aria-pressed={isInToDo}
					onClick={isInToDo ? handleRemoveFromToDo : handleAddToToDo}
					disabled={checkingToDo}
				>
					<span className={`pi ${isInToDo ? 'pi-check-circle' : 'pi-bookmark'}`} aria-hidden="true"></span>
					{isInToDo ? 'Dans ma liste' : 'À faire'}
				</button>
			)}
			{user && (
				<button type="button" className="recipe-action" onClick={() => setShowCollectionPicker(true)}>
					<span className="pi pi-folder-open" aria-hidden="true"></span>
					Collection
				</button>
			)}
			<button type="button" className="recipe-action" onClick={handleShare}>
				<span className="pi pi-share-alt" aria-hidden="true"></span>
				Partager
			</button>
			<button type="button" className="recipe-action" onClick={handlePin}>
				<span className="pi pi-pinterest" aria-hidden="true"></span>
				Épingler
			</button>
			</>
			)}
			<button type="button" className="recipe-action" onClick={handleDownloadPDF} disabled={isExporting}>
				<span className={`pi ${isExporting ? 'pi-spin pi-spinner' : 'pi-download'}`} aria-hidden="true"></span>
				PDF
			</button>
			<button type="button" className="recipe-action" onClick={handlePrintRecipe}>
				<span className="pi pi-print" aria-hidden="true"></span>
				Imprimer
			</button>
		</div>

		{showCollectionPicker && user && id && (
			<CollectionPicker userId={user.uid} recipeId={id} onClose={() => { setShowCollectionPicker(false); setTodoCheck((n) => n + 1); }} />
		)}
	</>
	);
};

export default RecipeActions;
