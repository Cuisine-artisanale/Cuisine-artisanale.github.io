"use client";
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import './recettes-admin.css';
import { db } from '@/lib/config/firebase';
import { revalidateRecipe } from '@/lib/utils/revalidate-recipe';
import { notifyRecipeApproved } from '@/lib/utils/notify-recipe-approved';
import { collection, onSnapshot, orderBy, query, deleteDoc, doc, getDoc, addDoc, updateDoc, limit } from 'firebase/firestore';
import { toastMessages } from '@/lib/utils/toast';
import { formatAmount } from '@/lib/utils/units';
import { syncRecipeIngredientsWithCatalog } from '@/lib/services/ingredient-catalog.service';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog/ConfirmDialog';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useUnits } from '@/hooks/useUnits';
import type { RecipePart } from '@/types';

interface RecetteInterface {
	recetteId: string;
	title: string;
	type: string;
	createdBy: string;
	createdAt?: Date;
	preparationTime?: number;
	cookingTime?: number;
	servings?: number;
	difficulty?: 'easy' | 'medium' | 'hard';
	images: string[];
	recipeParts?: RecipePart[];
}

type SortValue = 'createdAt:desc' | 'createdAt:asc' | 'title:asc' | 'title:desc';

const SORT_OPTIONS: { label: string; value: SortValue }[] = [
	{ label: 'Plus récentes', value: 'createdAt:desc' },
	{ label: 'Plus anciennes', value: 'createdAt:asc' },
	{ label: 'Titre A-Z', value: 'title:asc' },
	{ label: 'Titre Z-A', value: 'title:desc' },
];

const DIFFICULTY_LABELS = { easy: 'Facile', medium: 'Moyen', hard: 'Difficile' };

function formatTime(minutes?: number) {
	if (!minutes) return null;
	const hours = Math.floor(minutes / 60);
	const mins = minutes % 60;
	return [hours > 0 ? `${hours} h` : '', mins > 0 ? `${mins} min` : ''].filter(Boolean).join(' ');
}

function formatDate(date?: Date) {
	return date ? date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

/**
 * Modération des recettes proposées (collection recipesRequest).
 * Liste compacte à gauche, recette sélectionnée à droite : chaque zone défile seule,
 * les boutons d'action restent toujours au même endroit quelle que soit la longueur de la recette.
 */
export default function RecettesAdminPage() {
	const [recettes, setRecettes] = useState<RecetteInterface[]>([]);
	const [loading, setLoading] = useState(true);
	const [search, setSearch] = useState('');
	const [sort, setSort] = useState<SortValue>('createdAt:desc');
	const [selectedId, setSelectedId] = useState<string | null>(null);
	// Sur téléphone, la liste et le détail s'affichent l'un après l'autre
	const [mobileDetail, setMobileDetail] = useState(false);
	const [busy, setBusy] = useState(false);
	const { showToast } = useToast();
	const { index: unitIndex } = useUnits();
	const { confirm, visible, dialogState, handleAccept, handleReject } = useConfirmDialog();

	useEffect(() => {
		const recettesQuery = query(collection(db, 'recipesRequest'), orderBy('createdAt', 'desc'), limit(100));
		return onSnapshot(recettesQuery, (snapshot) => {
			setRecettes(snapshot.docs.map((snap) => {
				const data = snap.data();
				return {
					...data,
					recetteId: snap.id,
					title: data.title || 'Sans titre',
					type: data.type || '',
					createdBy: data.createdBy || '',
					createdAt: data.createdAt?.toDate(),
					images: data.images || [],
				} as RecetteInterface;
			}));
			setLoading(false);
		}, (error) => {
			console.error('Erreur de chargement des recettes à valider :', error);
			showToast({ severity: 'error', summary: toastMessages.error.default, detail: 'Impossible de charger les recettes' });
			setLoading(false);
		});
		// showToast change à chaque rendu du fournisseur : un seul abonnement suffit
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const visibleRecettes = useMemo(() => {
		const term = search.trim().toLowerCase();
		const [field, order] = sort.split(':');
		const direction = order === 'asc' ? 1 : -1;
		return recettes
			.filter((recette) => !term || [recette.title, recette.type, recette.createdBy].some((value) => value.toLowerCase().includes(term)))
			.sort((a, b) => direction * (field === 'title'
				? a.title.localeCompare(b.title, 'fr')
				: (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0)));
	}, [recettes, search, sort]);

	// Après une validation ou un rejet, la recette suivante de la liste est sélectionnée
	const selected = visibleRecettes.find((recette) => recette.recetteId === selectedId) ?? visibleRecettes[0] ?? null;

	const select = (recetteId: string) => {
		setSelectedId(recetteId);
		setMobileDetail(true);
	};

	const handleAcceptRequest = async (recette: RecetteInterface) => {
		setBusy(true);
		try {
			const recetteRef = doc(db, 'recipesRequest', recette.recetteId);
			const recetteSnap = await getDoc(recetteRef);
			if (!recetteSnap.exists()) {
				showToast({ severity: 'error', summary: toastMessages.error.default, detail: 'Recette introuvable' });
				return;
			}

			// editedByAdmin : marqueur de la demande, sert seulement à l'email de l'auteur
			const { editedByAdmin, ...recetteData } = recetteSnap.data();

			// Les ingrédients nouveaux n'entrent au catalogue qu'ici, une fois la recette validée
			const { recipeParts, created } = await syncRecipeIngredientsWithCatalog(recetteData.recipeParts);

			const recipeRef = await addDoc(collection(db, 'recipes'), {
				...recetteData,
				recipeParts,
				createdAt: new Date(),
				likes: [],
				// Compteurs maintenus par les Cloud Functions : jamais repris d'une demande
				likesCount: 0,
				ratingCount: 0,
				ratingAverage: null,
				viewsCount: 0,
				popularity: 0,
			});

			const id = recipeRef.id;
			await updateDoc(recipeRef, { id });
			// La liste des recettes et les pages régions sont en cache : la nouvelle recette y apparaît tout de suite
			revalidateRecipe({ id, url: recetteData.url }, { lists: true });

			await deleteDoc(recetteRef);
			setMobileDetail(false);

			const notification = await notifyRecipeApproved(id, editedByAdmin === true);
			const details = [
				created.length > 0
					? `Recette publiée. Ajouté au catalogue : ${created.join(', ')}`
					: 'La recette a été acceptée et publiée',
				notification === 'sent' ? 'Email envoyé à l\'auteur.' : notification === 'failed' ? 'Email à l\'auteur non envoyé.' : '',
			];

			showToast({
				severity: notification === 'failed' ? 'warn' : 'success',
				summary: toastMessages.success.default,
				detail: details.filter(Boolean).join(' '),
			});
		} catch (error) {
			console.error('Erreur de publication de la recette :', error);
			showToast({ severity: 'error', summary: toastMessages.error.default, detail: 'Erreur lors de l\'acceptation de la recette' });
		} finally {
			setBusy(false);
		}
	};

	const handleRejectRequest = async (recetteId: string) => {
		setBusy(true);
		try {
			await deleteDoc(doc(db, 'recipesRequest', recetteId));
			setMobileDetail(false);
			showToast({ severity: 'info', summary: toastMessages.info.default, detail: 'La recette a été rejetée' });
		} catch (error) {
			console.error('Erreur de rejet de la recette :', error);
			showToast({ severity: 'error', summary: toastMessages.error.default, detail: 'Erreur lors du rejet de la recette' });
		} finally {
			setBusy(false);
		}
	};

	const confirmAccept = (recette: RecetteInterface) => {
		confirm({
			message: `Publier la recette « ${recette.title} » sur le site ?`,
			header: 'Publier la recette',
			icon: 'pi pi-check-circle',
			acceptLabel: 'Publier',
			rejectLabel: 'Annuler',
			onAccept: () => handleAcceptRequest(recette),
		});
	};

	const confirmReject = (recette: RecetteInterface) => {
		confirm({
			message: `Rejeter et supprimer la recette « ${recette.title} » ? Cette action est définitive.`,
			header: 'Rejeter la recette',
			icon: 'pi pi-exclamation-triangle',
			acceptLabel: 'Rejeter',
			rejectLabel: 'Annuler',
			onAccept: () => handleRejectRequest(recette.recetteId),
		});
	};

	if (loading) {
		return (
			<div className="loading-container">
				<div className="spinner"></div>
				<p>Chargement des recettes...</p>
			</div>
		);
	}

	return (
		<div className="recipes-admin">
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

			<div className="recipes-header">
				<h1>
					Recettes à valider <span className="review-count">{recettes.length}</span>
				</h1>
				<div className="recipes-header-actions">
					<div className="input-icon-left">
						<i className="pi pi-search" />
						<input
							type="search"
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							placeholder="Titre, type, auteur…"
							aria-label="Rechercher une recette"
							className="search-input"
						/>
					</div>
					<select value={sort} onChange={(e) => setSort(e.target.value as SortValue)} className="sort-dropdown" aria-label="Trier">
						{SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
					</select>
				</div>
			</div>

			{visibleRecettes.length === 0 ? (
				<div className="empty-message">
					<i className="pi pi-check-circle" aria-hidden="true" />
					{recettes.length === 0 ? 'Aucune recette en attente de validation.' : 'Aucune recette ne correspond à la recherche.'}
				</div>
			) : (
				<div className={`review-layout${mobileDetail ? ' show-detail' : ''}`}>
					<ul className="review-list" aria-label="Recettes en attente">
						{visibleRecettes.map((recette) => (
							<li key={recette.recetteId}>
								<button
									type="button"
									className={`review-item${recette.recetteId === selected?.recetteId ? ' is-selected' : ''}`}
									onClick={() => select(recette.recetteId)}
									aria-current={recette.recetteId === selected?.recetteId}
								>
									{recette.images[0] ? (
										// eslint-disable-next-line @next/next/no-img-element -- miniature d'administration
										<img src={recette.images[0]} alt="" className="review-item-thumb" loading="lazy" />
									) : (
										<span className="review-item-thumb is-empty"><i className="pi pi-image" aria-hidden="true" /></span>
									)}
									<span className="review-item-text">
										<span className="review-item-title">{recette.title}</span>
										<span className="review-item-meta">
											{[recette.type, recette.createdBy, formatDate(recette.createdAt)].filter(Boolean).join(' · ')}
										</span>
									</span>
								</button>
							</li>
						))}
					</ul>

					{selected && (
						<article className="review-detail" key={selected.recetteId}>
							<header className="review-detail-header">
								<button type="button" className="review-back" onClick={() => setMobileDetail(false)}>
									<i className="pi pi-arrow-left" aria-hidden="true" /> Liste
								</button>
								<div className="review-detail-heading">
									<h2>{selected.title}</h2>
									<p>
										{selected.type && <span className="review-type-tag">{selected.type}</span>}
										<span><i className="pi pi-user" aria-hidden="true" /> {selected.createdBy || 'Auteur inconnu'}</span>
										{selected.createdAt && <span><i className="pi pi-calendar" aria-hidden="true" /> {formatDate(selected.createdAt)}</span>}
									</p>
								</div>
								<div className="review-actions">
									<Link
										href={`/recettes/edit?id=${encodeURIComponent(selected.recetteId)}&source=demande`}
										className="review-btn"
									>
										<i className="pi pi-pencil" aria-hidden="true" /> Modifier
									</Link>
									<button type="button" className="review-btn is-danger" onClick={() => confirmReject(selected)} disabled={busy}>
										<i className="pi pi-times" aria-hidden="true" /> Rejeter
									</button>
									<button type="button" className="review-btn is-primary" onClick={() => confirmAccept(selected)} disabled={busy}>
										<i className="pi pi-check" aria-hidden="true" /> Publier
									</button>
								</div>
							</header>

							<div className="review-detail-body">
								<ul className="review-facts">
									<li><span>Préparation</span>{formatTime(selected.preparationTime) ?? '—'}</li>
									<li><span>Cuisson</span>{formatTime(selected.cookingTime) ?? '—'}</li>
									<li><span>Personnes</span>{selected.servings ?? '—'}</li>
									<li><span>Difficulté</span>{selected.difficulty ? DIFFICULTY_LABELS[selected.difficulty] : '—'}</li>
								</ul>

								{selected.images.length > 0 && (
									<div className="review-images">
										{selected.images.map((image) => (
											<a key={image} href={image} target="_blank" rel="noopener noreferrer">
												{/* eslint-disable-next-line @next/next/no-img-element -- photo proposée, aperçu d'administration */}
												<img src={image} alt="" loading="lazy" />
											</a>
										))}
									</div>
								)}

								{(selected.recipeParts ?? []).map((part, partIndex) => (
									<section key={partIndex} className="review-part">
										{(part.title || (selected.recipeParts?.length ?? 0) > 1) && <h3>{part.title || `Partie ${partIndex + 1}`}</h3>}
										<div className="review-part-columns">
											<div>
												<h4>Ingrédients ({part.ingredients.length})</h4>
												<ul className="review-ingredients">
													{part.ingredients.map((ingredient, ingredientIndex) => {
														const amount = formatAmount(ingredient.quantity, unitIndex, { unit: ingredient.unit, unitId: ingredient.unitId }).text;
														return (
															<li key={ingredientIndex}>
																<span>{ingredient.name}</span>
																{amount && <span className="review-amount">{amount}</span>}
															</li>
														);
													})}
												</ul>
											</div>
											<div>
												<h4>Étapes ({part.steps.length})</h4>
												<ol className="review-steps">
													{part.steps.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}
												</ol>
											</div>
										</div>
									</section>
								))}
							</div>
						</article>
					)}
				</div>
			)}
		</div>
	);
}
