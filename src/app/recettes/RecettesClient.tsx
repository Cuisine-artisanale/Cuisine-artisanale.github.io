"use client";
import { useEffect, useState, useRef, useCallback } from 'react';
import { getRecipeStats, type RecipeStats } from '@/lib/utils/recipe-stats';
import { DEPARTEMENT_NAMES } from '@/constants/departements';
import './RecettesClient.css';
import Filtre from '@/components/features/Filtre/Filtre';
import Recette from '@/components/features/Recette/Recette';
import AddRecette from '@/components/features/AddRecette/AddRecette';
import { loadFirestore } from '@/lib/config/firestore-lazy';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { RecipeCardData, RecipesPage } from '@/lib/server/listings';
import { SHUFFLE_SEED_COOKIE } from '@/lib/utils/weighted-shuffle';

interface RecetteData {
	recetteId: string;
	title: string;
	type: string;
	images?: string[];
	position: string;
	url?: string;
	stats?: RecipeStats;
	/** Temps total (préparation + cuisson), en minutes */
	time?: number;
	score?: number;
}

interface RecettesClientProps {
	/** Première page (sans filtre) rendue côté serveur */
	initialPage?: RecipesPage;
	/** Bandeau « Nouveautés » (liste sans filtre) */
	newRecipes?: RecipeCardData[];
	/** Graine du mélange pondéré, tirée par le serveur à chaque affichage de la page */
	seed: number;
}

function generateWordVariants(word: string): string[] {
	const base = word.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); // supprime les accents
	const variants = new Set<string>([base]);

	// Gérer pluriels simples
	if (base.endsWith("s")) variants.add(base.slice(0, -1));
	else variants.add(base + "s");

	// Gérer quelques formes simples de fautes
	if (base.endsWith("ie")) variants.add(base.slice(0, -2) + "y");
	if (base.endsWith("y")) variants.add(base.slice(0, -1) + "ie");

	return Array.from(variants);
}

function levenshtein(a: string, b: string): number {
	const m = a.length;
	const n = b.length;
	const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

	for (let i = 0; i <= m; i++) dp[i][0] = i;
	for (let j = 0; j <= n; j++) dp[0][j] = j;

	for (let i = 1; i <= m; i++) {
		for (let j = 1; j <= n; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			dp[i][j] = Math.min(
				dp[i - 1][j] + 1, // suppression
				dp[i][j - 1] + 1, // insertion
				dp[i - 1][j - 1] + cost // remplacement
			);
		}
	}
	return dp[m][n];
}

function similarity(a: string, b: string): number {
	const maxLen = Math.max(a.length, b.length);
	return 1 - levenshtein(a.toLowerCase(), b.toLowerCase()) / maxLen;
}

export default function RecettesClient({ initialPage, newRecipes = [], seed }: RecettesClientProps) {
	const [displayedRecettes, setDisplayedRecettes] = useState<RecetteData[]>(initialPage?.recettes ?? []);
	// Évite de recharger la première page déjà fournie par le serveur
	const skipInitialFetch = useRef(!!initialPage);

	// Même mélange pendant toute la visite : la graine est gardée dans un cookie de session
	// (sans date d'expiration : effacé à la fermeture du navigateur), relu par le serveur.
	useEffect(() => {
		document.cookie = `${SHUFFLE_SEED_COOKIE}=${seed}; path=/recettes; SameSite=Lax`;
	}, [seed]);
	const searchParams = useSearchParams();
	const departements = DEPARTEMENT_NAMES;
	const [itemsPerPage] = useState(12);
	const observerTarget = useRef<HTMLDivElement>(null);
	const [isLoading, setIsLoading] = useState(false);
	const [hasMore, setHasMore] = useState(initialPage ? initialPage.hasMore : true);
	// Dernier chargement en échec : affiche un message au lieu des cartes d'attente
	const [loadFailed, setLoadFailed] = useState(false);
	// Prochaine page à demander à /api/recipes/list (la page 0 vient du serveur)
	const [nextPage, setNextPage] = useState(initialPage ? 1 : 0);
	const [currentFilters, setCurrentFilters] = useState({ type: '', position: '', keywords: '' });

	/**
	 * Recherche par mots-clés : Firestore + similarité des titres, sans pagination.
	 * Sans mot-clé (avec ou sans filtre type / département) : mélange aléatoire pondéré
	 * par la popularité, page par page, via /api/recipes/list (même graine que la page 0).
	 */
	const fetchRecettes = useCallback(async (pageIndex: number, filters: { type: string; position: string; keywords: string }) => {
		try {
			setIsLoading(true);
			setLoadFailed(false);
			const { keywords, type, position } = filters;

			if (!keywords) {
				const params = new URLSearchParams({ seed: String(seed), page: String(pageIndex) });
				if (type) params.set('type', type);
				if (position) params.set('position', position);
				const response = await fetch(`/api/recipes/list?${params.toString()}`);
				if (!response.ok) throw new Error(`Liste des recettes indisponible (${response.status})`);
				const data: RecipesPage = await response.json();
				setDisplayedRecettes((prev) => (pageIndex === 0 ? data.recettes : [...prev, ...data.recettes]));
				setHasMore(data.hasMore);
				setNextPage(pageIndex + 1);
				return;
			}

			// Firestore n'est chargé qu'au premier besoin (recherche par mots-clés)
			const { db, collection, getDocs, query, where, limit, orderBy } = await loadFirestore();
			const recettesCollection = collection(db, "recipes");

			{
				const allRecettesMap = new Map<string, RecetteData>();

				if (keywords) {
					// Chercher par mots-clés - charger plus de données pour la similarité
					const words = keywords.split(" ");
					let foundByKeywords = false;

					for (const word of words) {
						const variants = generateWordVariants(word);
						if (variants.length === 0) continue;

						// Pas d'orderBy ici : avec array-contains-any il exigerait un index composite,
						// et les résultats sont de toute façon triés plus bas par ressemblance avec la recherche
						const wordQuery = query(
							recettesCollection,
							where("titleKeywords", "array-contains-any", variants),
							limit(itemsPerPage * 4) // Charge 4x plus pour avoir plus de résultats à filtrer
						);

						const querySnapshot = await getDocs(wordQuery);
						if (querySnapshot.size > 0) {
							foundByKeywords = true;
						}
						querySnapshot.forEach((doc) => {
							const data = doc.data();
							allRecettesMap.set(doc.id, {
								title: data.title,
								type: data.type,
								position: data.position,
								recetteId: doc.id,
								images: data.images ?? [],
								url: data.url,
								stats: getRecipeStats(data),
								time: (Number(data.preparationTime) || 0) + (Number(data.cookingTime) || 0) || undefined,
							});
						});
					}

					// Si rien trouvé par keywords, charger un lot général pour faire de la similarité
					if (!foundByKeywords || allRecettesMap.size < itemsPerPage) {
						const generalQuery = query(
							recettesCollection,
							orderBy("title"),
							limit(itemsPerPage * 3)
						);
						const generalSnapshot = await getDocs(generalQuery);
						generalSnapshot.forEach((doc) => {
							const data = doc.data();
							allRecettesMap.set(doc.id, {
								title: data.title,
								type: data.type,
								position: data.position,
								recetteId: doc.id,
								images: data.images ?? [],
								url: data.url,
								stats: getRecipeStats(data),
								time: (Number(data.preparationTime) || 0) + (Number(data.cookingTime) || 0) || undefined,
							});
						});
					}
				}

				let recettesData = Array.from(allRecettesMap.values());

				// Appliquer la similarité si mots-clés présents
				if (keywords) {
					const cleanedKeywords = keywords.toLowerCase().split(" ");
					const SIMILARITY_THRESHOLD = 0.5;

					recettesData = recettesData
						.map((r) => {
							const title = r.title.toLowerCase();
							// Calculer le meilleur score de similarité pour chaque mot-clé
							const maxScore = Math.max(
								...cleanedKeywords.map((k) => {
									const levScore = similarity(k, title);
									const containsBonus = title.includes(k) ? 1.0 : 0;
									const startsWithBonus = title.split(" ").some(word => word.startsWith(k)) ? 0.8 : 0;
									return Math.max(levScore, containsBonus, startsWithBonus);
								})
							);
							return { ...r, score: maxScore };
						})
						.filter((r) => r.score >= SIMILARITY_THRESHOLD)
						.sort((a, b) => (b.score || 0) - (a.score || 0))
						.slice(0, itemsPerPage);
				}

				// Filtrer selon le type et la position (si pas déjà filtré par requête)
				if (type && keywords) {
					recettesData = recettesData.filter((r) => r.type === type);
				}
				if (position && keywords) {
					recettesData = recettesData.filter((r) => r.position === position);
				}

				setDisplayedRecettes(recettesData);
				setHasMore(false); // Pas de pagination infini avec filtres pour l'instant
			}
		} catch (error) {
			console.error("Error getting recettes: ", error);
			setLoadFailed(true);
			setHasMore(false);
		} finally {
			setIsLoading(false);
		}
	}, [seed, itemsPerPage]);

	// Filtres lus dans l'URL : une nouvelle recherche repart de la première page
	const typeParam = searchParams.get('type') || '';
	const positionParam = searchParams.get('position') || '';
	const keywordsParam = searchParams.get('keywords') || '';

	useEffect(() => {
		const type = typeParam;
		const position = positionParam;
		const keywords = keywordsParam;
		setCurrentFilters({ type, position, keywords });

		if (skipInitialFetch.current) {
			skipInitialFetch.current = false;
			if (!type && !position && !keywords) return;
		}

		setDisplayedRecettes([]);
		setNextPage(0);
		setHasMore(true);
		fetchRecettes(0, { type, position, keywords });
	}, [typeParam, positionParam, keywordsParam, fetchRecettes]);

	// Charger plus de recettes au scroll
	const loadMoreRecettes = useCallback(() => {
		if (isLoading || !hasMore || currentFilters.keywords) return;
		fetchRecettes(nextPage, currentFilters);
	}, [isLoading, hasMore, nextPage, currentFilters, fetchRecettes]);

	// Intersection Observer pour le infinite scroll
	useEffect(() => {
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0].isIntersecting && !isLoading && hasMore) {
					loadMoreRecettes();
				}
			},
			{ threshold: 0.1 }
		);

		const target = observerTarget.current;
		if (target) {
			observer.observe(target);
		}

		return () => {
			if (target) {
				observer.unobserve(target);
			}
		};
	}, [loadMoreRecettes, isLoading, hasMore]);

	const showNewRecipes =
		newRecipes.length > 0 && !currentFilters.type && !currentFilters.position && !currentFilters.keywords;

	return (
		<div className="Recettes">
			<section className='filter_section'>
				<Filtre />
				<Link href="/frigo" className="recettes-fridge-link">
					<span className="pi pi-box" aria-hidden="true"></span>
					<span>
						<strong>Que cuisiner avec mon frigo ?</strong>
						Indiquez ce que vous avez, on trouve les recettes.
					</span>
				</Link>
				<AddRecette />
			</section>
			<section className='recettes_section'>
				{showNewRecipes && (
					<>
						<h2 className="recettes-heading">
							<span className="pi pi-sparkles" aria-hidden="true"></span>
							Nouveautés
						</h2>
						{newRecipes.map((recette) => (
							<Recette
								key={`new-${recette.recetteId}`}
								recetteId={recette.recetteId}
								url={recette.url}
								stats={recette.stats}
								title={recette.title}
								type={recette.type}
								images={recette.images}
								position={departements.get(recette.position) || ''}
								time={recette.time}
							/>
						))}
						<h2 className="recettes-heading">Toutes les recettes</h2>
					</>
				)}

				{displayedRecettes.length === 0 && !isLoading && !hasMore && (
					<p className="recettes-empty" role="status">
						{loadFailed
							? "Les recettes n'ont pas pu être chargées. Réessayez dans un instant."
							: 'Aucune recette ne correspond à votre recherche.'}
					</p>
				)}

				{displayedRecettes.length === 0 && !isLoading && hasMore && (
					Array.from({ length: 6 }).map((_, i) => (
						<div key={i} className="recipe-card-skeleton">
							<div className="skeleton-image"></div>
							<div className="skeleton-content">
								<div className="skeleton-text skeleton-title"></div>
								<div className="skeleton-text skeleton-subtitle"></div>
								<div className="skeleton-text skeleton-meta"></div>
							</div>
						</div>
					))
				)}

				{displayedRecettes.map((recette) => (
					<Recette
						key={recette.recetteId}
						recetteId={recette.recetteId}
						url={recette.url}
						stats={recette.stats}
						title={recette.title}
						type={recette.type}
						images={recette.images}
						position={departements.get(recette.position) || ''}
						time={recette.time}
					/>
				))}

				{isLoading && (
					Array.from({ length: 3 }).map((_, i) => (
						<div key={`loading-${i}`} className="recipe-card-skeleton">
							<div className="skeleton-image"></div>
							<div className="skeleton-content">
								<div className="skeleton-text skeleton-title"></div>
								<div className="skeleton-text skeleton-subtitle"></div>
								<div className="skeleton-text skeleton-meta"></div>
							</div>
						</div>
					))
				)}

				{/* Observer target pour infinite scroll */}
				<div ref={observerTarget} className="observer-target" />
			</section>
		</div>
	);
}

