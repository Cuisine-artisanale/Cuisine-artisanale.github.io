"use client";
import React, { useState } from 'react';
import { Button } from 'primereact/button';
import { Rating } from 'primereact/rating';
import { InputTextarea } from 'primereact/inputtextarea';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { loadFirestore } from '@/lib/config/firestore-lazy';
import type { RecipeReview } from '@/lib/server/recipes';

/** Date d'un avis, au même format sur le serveur et dans le navigateur (pas d'écart à l'hydratation). */
function formatReviewDate(iso?: string): string {
	if (!iso) return '';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return date.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });
}


interface RecipeReviewsProps {
	recipeId: string | null;
	/** Avis affichés : gardés par la fiche, qui en tire la note moyenne */
	reviews: RecipeReview[];
	setReviews: React.Dispatch<React.SetStateAction<RecipeReview[]>>;
	/** Fait régénérer la fiche en cache après un avis ajouté ou supprimé */
	refreshCache: () => void;
}

/** Section « Avis et commentaires » de la fiche recette : formulaire et liste des avis */
const RecipeReviews: React.FC<RecipeReviewsProps> = ({ recipeId: id, reviews, setReviews, refreshCache }) => {
	const { role, user } = useAuth();
	const { showToast } = useToast();
	const userId = user?.uid;
	const [newReview, setNewReview] = useState('');
	const [newRating, setNewRating] = useState<number | null>(null);

	const handleAddReview = async () => {
		if (!userId) {
			showToast({
				severity: 'warn',
				summary: 'Connexion requise',
				detail: 'Connectez-vous pour laisser un avis'
			});
			return;
		}

		if (!id || !newReview.trim() || !newRating) {
			showToast({
				severity: 'warn',
				summary: 'Champs manquants',
				detail: 'Ajoutez une note et un message'
			});
			return;
		}

		try {
			// Un avis par personne et par recette : l'id est imposé par les règles Firestore.
			// Envoyer un nouvel avis remplace le précédent.
			const { db, doc, setDoc, serverTimestamp } = await loadFirestore();
			const reviewId = `${userId}_${id}`;
			const review = {
				recipeId: id,
				userId,
				userName: user?.displayName || "Utilisateur",
				message: newReview.trim(),
				rating: newRating,
			};
			await setDoc(doc(db, "reviews", reviewId), { ...review, createdAt: serverTimestamp() });

			// Affichage immédiat : l'avis remplace l'éventuel avis précédent de l'utilisateur
			setReviews((prev) => [
				{ id: reviewId, ...review, createdAt: new Date().toISOString() },
				...prev.filter((r) => r.id !== reviewId),
			]);
			refreshCache();

			setNewReview('');
			setNewRating(null);
			showToast({
				severity: 'success',
				summary: 'Merci !',
				detail: 'Votre avis a été enregistré'
			});
		} catch (error) {
			console.error("Erreur lors de l'ajout de l'avis :", error);
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: 'Impossible d’ajouter l’avis'
			});
		}
	};

	const deleteReview = async (id: string) => {
		try {
			const { db, doc, deleteDoc } = await loadFirestore();
			await deleteDoc(doc(db, "reviews", id));
			setReviews((prev) => prev.filter((review) => review.id !== id));
			refreshCache();

			showToast({
				severity: 'success',
				summary: 'Avis supprimé',
				detail: "L'avis a été supprimé"
			})
		} catch {
			showToast({
				severity: 'error',
				summary: 'Erreur',
				detail: "Impossible de supprimer l'avis"
			})
		}
	};

	return (
	<div className="recette-reviews-section" id="avis">
		<h2>Avis et commentaires</h2>

		<div className="recette-reviews-container">
			{/* Formulaire d'avis */}
			<div className="recette-review-form">
				<h3>Partager votre avis</h3>

				<div className="form-group">
					<label>Votre note</label>
					<Rating value={newRating ?? undefined} onChange={(e) => setNewRating(e.value ?? null)} cancel={false} />
				</div>

				<InputTextarea
					value={newReview}
					onChange={(e) => setNewReview(e.target.value)}
					rows={4}
					placeholder="Partagez votre expérience..."
					className="review-textarea"
				/>

				<Button
					label="Envoyer mon avis"
					icon="pi pi-send"
					onClick={handleAddReview}
					disabled={!user}
					className="submit-button"
				/>

				{!user && (
					<p className="login-required">Connectez-vous pour laisser un avis</p>
				)}
			</div>

			{/* Liste des avis */}
			<div className="recette-reviews-list-container">
				{reviews.length === 0 ? (
					<p className="no-reviews">Soyez le premier à laisser un avis !</p>
				) : (
					<ul className="recette-reviews-list">
						{reviews.map((r) => (
							<li key={r.id} className="recette-review">
								<div className="recette-review-header">
									<div className="review-user-info">
										<strong ><a href={`/profil?id=${r.userId}`}>{r.userName}</a></strong>
										<Rating value={r.rating} readOnly cancel={false} />
									</div>
									{user && (role == "admin" || r.userId === userId) && (
										<Button
											icon="pi pi-trash"
											onClick={() => deleteReview(r.id!)}
											className="p-button-danger p-button-rounded p-button-sm"
											tooltip="Supprimer l'avis"
											tooltipOptions={{ position: 'bottom' }}
										/>
									)}
								</div>
								<p className="review-message">{r.message}</p>
								<small className="review-date">{formatReviewDate(r.createdAt)}</small>
							</li>
						))}
					</ul>
				)}
			</div>
		</div>
	</div>
	);
};

export default RecipeReviews;
