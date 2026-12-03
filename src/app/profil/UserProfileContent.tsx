"use client";
import React, { useCallback, useState, useEffect } from 'react';
import Image from 'next/image';
import { isOptimizableImage } from '@/lib/utils/image';
import { getRecipeStats, type RecipeStats } from '@/lib/utils/recipe-stats';
import './user-profile.css';
import { doc, getDoc, collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/config/firebase';
import UserStats from '@/components/features/UserStats/UserStats';
import Recette from '@/components/features/Recette/Recette';
import Breadcrumb from '@/components/layout/Breadcrumb/Breadcrumb';

interface UserData {
	displayName: string;
	photoURL?: string;
	uid: string;
}

interface RecetteInterface {
	recetteId: string;
	url?: string;
	stats?: RecipeStats;
	title: string;
	type: string;
	images?: string[];
	position: string;
	createdAt?: Date;
}

interface UserProfileContentProps {
	userId: string | null;
}

export default function UserProfileContent({ userId }: UserProfileContentProps) {
	const [user, setUser] = useState<UserData | null>(null);
	const [allRecipes, setAllRecipes] = useState<RecetteInterface[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [first, setFirst] = useState(0);
	const [rows] = useState(10);

	const fetchUserProfile = useCallback(async () => {
		if (!userId) {
			setError('Aucun utilisateur spécifié');
			setLoading(false);
			return;
		}

		try {
			setLoading(true);
			setError(null);

			// Profil public uniquement (pseudo, avatar) : l'email reste privé
			const userRef = doc(db, 'publicProfiles', userId);
			const userSnap = await getDoc(userRef);

			if (!userSnap.exists()) {
				setError('Utilisateur non trouvé');
				setLoading(false);
				setUser(null);
				return;
			}

			const userData = userSnap.data();
			setUser({
				displayName: userData.displayName || 'Utilisateur',
				photoURL: userData.photoURL || undefined,
				uid: userId
			});
		} catch (err) {
			console.error('Error fetching user:', err);
			setError('Erreur lors du chargement du profil');
			setUser(null);
		} finally {
			setLoading(false);
		}
	}, [userId]);

	// Toutes les recettes de l'auteur sont chargées une fois ; la pagination découpe la liste à l'affichage
	const fetchUserRecipes = useCallback(async () => {
		if (!userId) return;

		try {
			const recipesCollection = collection(db, 'recipes');
			const allRecettesQuery = query(
				recipesCollection,
				where('createdBy', '==', userId)
			);
			const querySnapshot = await getDocs(allRecettesQuery);

			const allRecettesData: RecetteInterface[] = querySnapshot.docs.map((doc) => {
				const data = doc.data();
				return {
					title: data.title,
					type: data.type,
					position: data.position,
					recetteId: doc.id,
					images: data.images,
					url: data.url,
					stats: getRecipeStats(data),
					createdAt: data.createdAt?.toDate(),
				} as RecetteInterface;
			});

			setAllRecipes(allRecettesData);
		} catch (error) {
			console.error('Error fetching recipes:', error);
			setError('Erreur lors du chargement des recettes');
		}
	}, [userId]);

	useEffect(() => {
		if (userId) {
			setLoading(true);
			setError(null);
			setFirst(0);
			fetchUserProfile();
			fetchUserRecipes();
		} else {
			setError('Aucun utilisateur spécifié');
			setLoading(false);
		}
	}, [userId, fetchUserProfile, fetchUserRecipes]);

	const recipes = allRecipes.slice(first, first + rows);
	const totalRecords = allRecipes.length;

	const handlePageChange = (newFirst: number) => {
		setFirst(newFirst);
	};

	const totalPages = Math.ceil(totalRecords / rows);
	const currentPage = Math.floor(first / rows) + 1;
	const startRecord = first + 1;
	const endRecord = Math.min(first + rows, totalRecords);

	if (loading) {
		return (
			<div className="user-profile-container">
				<Breadcrumb />
				<div className="user-profile-loading">
					<div className="spinner"></div>
					<p>Chargement du profil...</p>
				</div>
			</div>
		);
	}

	if (error || !user || !userId) {
		return (
			<div className="user-profile-container">
				<Breadcrumb />
				<div className="error-card">
					<div className="error-message">
						<i className="pi pi-exclamation-triangle"></i>
						<span>{error || 'Profil non trouvé. Veuillez spécifier un utilisateur.'}</span>
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="user-profile-container">
			<Breadcrumb />

			<div className="profile-header-card">
				<div className="profile-header">
					<div className="profile-info">
						{user.photoURL ? (
							<Image
								src={user.photoURL}
								alt={user.displayName}
								className="user-avatar"
								width={80}
								height={80}
								unoptimized={!isOptimizableImage(user.photoURL)}
							/>
						) : (
							<div
								className="user-avatar user-avatar-placeholder"
								style={{ backgroundColor: 'var(--primary-color)' }}
							>
								{user.displayName?.charAt(0) || 'U'}
							</div>
						)}
						<div className="profile-details">
							<h1>{user.displayName}</h1>
						</div>
					</div>
				</div>
			</div>

			{user && <UserStats userId={user.uid} isPublicProfile={true} />}

			<div className="recipes-card">
				<div className="recipes-header">
					<h2>Recettes créées par {user.displayName}</h2>
				</div>

				{totalRecords === 0 ? (
					<div className="empty-state">
						<i className="pi pi-book empty-icon"></i>
						<h3>{user.displayName} n'a pas encore créé de recettes</h3>
					</div>
				) : (
					<>
						<div className="recipes-grid">
							{recipes.map((recette) => (
								<Recette
									key={recette.recetteId}
									recetteId={recette.recetteId}
									title={recette.title}
									type={recette.type}
									images={recette.images}
									position={recette.position}
									url={recette.url}
									stats={recette.stats}
								/>
							))}
						</div>
						{totalRecords > rows && (
							<div className="pagination-wrapper">
								<div className="pagination-info">
									Affichage de {startRecord} à {endRecord} sur {totalRecords}
								</div>
								<div className="pagination">
									<button
										className="pagination-btn"
										onClick={() => handlePageChange(0)}
										disabled={first === 0}
										aria-label="Première page"
									>
										<i className="pi pi-angle-double-left"></i>
									</button>
									<button
										className="pagination-btn"
										onClick={() => handlePageChange(Math.max(0, first - rows))}
										disabled={first === 0}
										aria-label="Page précédente"
									>
										<i className="pi pi-angle-left"></i>
									</button>
									<div className="pagination-pages">
										{Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
											const pageFirst = (page - 1) * rows;
											if (
												page === 1 ||
												page === totalPages ||
												(page >= currentPage - 1 && page <= currentPage + 1)
											) {
												return (
													<button
														key={page}
														className={`pagination-page ${page === currentPage ? 'active' : ''}`}
														onClick={() => handlePageChange(pageFirst)}
														aria-label={`Page ${page}`}
													>
														{page}
													</button>
												);
											} else if (page === currentPage - 2 || page === currentPage + 2) {
												return <span key={page} className="pagination-ellipsis">...</span>;
											}
											return null;
										})}
									</div>
									<button
										className="pagination-btn"
										onClick={() => handlePageChange(Math.min(totalRecords - rows, first + rows))}
										disabled={first + rows >= totalRecords}
										aria-label="Page suivante"
									>
										<i className="pi pi-angle-right"></i>
									</button>
									<button
										className="pagination-btn"
										onClick={() => handlePageChange((totalPages - 1) * rows)}
										disabled={first + rows >= totalRecords}
										aria-label="Dernière page"
									>
										<i className="pi pi-angle-double-right"></i>
									</button>
								</div>
							</div>
						)}
					</>
				)}
			</div>
		</div>
	);
}

