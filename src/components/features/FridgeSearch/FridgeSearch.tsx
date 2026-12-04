"use client";
import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Recette from '@/components/features/Recette/Recette';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import { trackEvent } from '@/lib/analytics/track';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';
import { FRIDGE_MAX_INGREDIENTS, FRIDGE_MAX_LENGTH, FRIDGE_STORAGE_KEY, fridgeItemsUsedBy, mergeFridges } from '@/lib/utils/fridge';
import type { CollectionSuggestion } from '@/lib/server/collection-suggestions';
import './FridgeSearch.css';

interface FridgeSearchProps {
	/** Ingrédients des recettes du site, proposés pendant la saisie */
	knownIngredients: string[];
}

/** Contenu du frigo gardé sur l'appareil (pas de compte nécessaire) */
const STORAGE_KEY = FRIDGE_STORAGE_KEY;
/**
 * Compte avec lequel le frigo de l'appareil est déjà fusionné. À la connexion : même compte, le frigo
 * du compte fait foi (un ingrédient retiré ailleurs ne revient pas) ; sinon, les deux sont réunis.
 */
const LINKED_ACCOUNT_KEY = 'cuisine-artisanale:frigo-compte';
/** Délai avant d'enregistrer sur le compte (regroupe les ajouts rapides) */
const SAVE_DELAY = 800;
const MAX_INGREDIENTS = FRIDGE_MAX_INGREDIENTS;
const MAX_LENGTH = FRIDGE_MAX_LENGTH;
/** Exemples proposés quand le frigo est vide */
const EXAMPLES = ['Poireaux', 'Crème fraîche', 'Lardons', 'Œufs', 'Pommes de terre', 'Fromage'];

const CollectionPicker = dynamic(() => import('@/components/features/CollectionPicker/CollectionPicker'), { ssr: false });

function readStorage(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function writeStorage(key: string, value: string | null): void {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// Navigation privée ou stockage plein : rien de grave
	}
}

type Results =
	| { status: 'idle' }
	| { status: 'loading' }
	| { status: 'error' }
	| { status: 'ready'; suggestions: CollectionSuggestion[] };

export default function FridgeSearch({ knownIngredients }: FridgeSearchProps) {
	const [ingredients, setIngredients] = useState<string[]>([]);
	const [restored, setRestored] = useState(false);
	const [input, setInput] = useState('');
	const [results, setResults] = useState<Results>({ status: 'idle' });
	const { user, loading: authLoading } = useAuth();
	const pathname = usePathname();
	/** Compte sur lequel le frigo est enregistré (une fois celui du compte lu et fusionné) */
	const [accountUid, setAccountUid] = useState<string | null>(null);
	const [accountError, setAccountError] = useState(false);
	/** Dernière version enregistrée sur le compte, pour ne pas réécrire la même chose */
	const lastSaved = useRef<string | null>(null);
	/** Frigo actuel, lu quand celui du compte arrive (sans relancer la lecture à chaque ajout) */
	const ingredientsRef = useRef(ingredients);
	useEffect(() => {
		ingredientsRef.current = ingredients;
	}, [ingredients]);
	/** Recette dont on choisit les collections (connecté seulement) */
	const [pickerRecipeId, setPickerRecipeId] = useState<string | null>(null);
	const { showToast } = useToast();
	/** Recettes dont les ingrédients manquants sont sur la liste de course (ajout en cours ou fait) */
	const [shopping, setShopping] = useState<Record<string, 'pending' | 'done'>>({});

	const addMissingToShoppingList = async (s: CollectionSuggestion) => {
		if (!user || !s.missingItems?.length || shopping[s.recetteId]) return;
		setShopping((current) => ({ ...current, [s.recetteId]: 'pending' }));
		try {
			const { addIngredientsToShoppingList, getRecipeIdsOnShoppingList } = await import('@/lib/services/shopping.service');
			// Déjà ajoutée (ici ou depuis la recette) : on n'additionne pas les quantités une seconde fois
			if ((await getRecipeIdsOnShoppingList(user.uid)).has(s.recetteId)) {
				showToast({ severity: 'info', summary: 'Déjà sur votre liste', detail: `Les ingrédients de « ${s.title} » y sont déjà` });
			} else {
				await addIngredientsToShoppingList(user.uid, s.missingItems, s.recetteId, s.title);
				trackEvent('fridge_missing_to_list');
				showToast({
					severity: 'success',
					summary: 'Liste de course',
					detail: `${s.missingCount} ingrédient${s.missingCount > 1 ? 's' : ''} ajouté${s.missingCount > 1 ? 's' : ''}`
				});
			}
			setShopping((current) => ({ ...current, [s.recetteId]: 'done' }));
		} catch (error) {
			console.error('Ajout à la liste de course impossible :', error);
			setShopping((current) => {
				const next = { ...current };
				delete next[s.recetteId];
				return next;
			});
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible d\'ajouter les ingrédients à la liste de course' });
		}
	};

	// Frigo de la dernière visite (lu après le rendu : le serveur ne connaît pas l'appareil)
	useEffect(() => {
		try {
			const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
			if (Array.isArray(saved)) {
				setIngredients(saved.filter((i): i is string => typeof i === 'string').slice(0, MAX_INGREDIENTS));
			}
		} catch {
			// Stockage indisponible ou illisible : on part d'un frigo vide
		}
		setRestored(true);
	}, []);

	useEffect(() => {
		if (!restored) return;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(ingredients));
		} catch {
			// Navigation privée ou stockage plein : le frigo ne sera simplement pas retenu
		}
	}, [ingredients, restored]);

	// Connecté : on lit le frigo du compte et on le fusionne avec celui de l'appareil
	const uid = user?.uid ?? null;
	useEffect(() => {
		if (!restored || authLoading) return;
		setAccountError(false);
		if (!uid) {
			// Déconnecté : le frigo reste sur l'appareil ; à la prochaine connexion, il sera réuni à celui du compte
			setAccountUid(null);
			lastSaved.current = null;
			writeStorage(LINKED_ACCOUNT_KEY, null);
			return;
		}

		let cancelled = false;
		import('@/lib/services/fridge.service')
			.then(({ getAccountFridge }) => getAccountFridge(uid))
			.then((account) => {
				if (cancelled) return;
				const linked = readStorage(LINKED_ACCOUNT_KEY) === uid;
				const next = linked && account
					? account.slice(0, MAX_INGREDIENTS)
					: mergeFridges(ingredientsRef.current, account ?? []);
				// Si la fusion diffère du compte, l'enregistrement ci-dessous s'en charge
				lastSaved.current = JSON.stringify(account ?? []);
				writeStorage(LINKED_ACCOUNT_KEY, uid);
				setIngredients(next);
				setAccountUid(uid);
			})
			.catch((error) => {
				if (cancelled) return;
				console.error('Frigo du compte indisponible :', error);
				setAccountError(true);
			});
		return () => {
			cancelled = true;
		};
	}, [restored, authLoading, uid]);

	// Chaque changement est enregistré sur le compte (après un court délai)
	useEffect(() => {
		if (!accountUid) return;
		const json = JSON.stringify(ingredients);
		if (json === lastSaved.current) return;
		const timer = setTimeout(() => {
			import('@/lib/services/fridge.service')
				.then(({ saveAccountFridge }) => saveAccountFridge(accountUid, ingredients))
				.then(() => {
					lastSaved.current = json;
					setAccountError(false);
				})
				.catch((error) => {
					console.error('Frigo non enregistré sur le compte :', error);
					setAccountError(true);
				});
		}, SAVE_DELAY);
		return () => clearTimeout(timer);
	}, [ingredients, accountUid]);

	// Frigo modifié dans un autre onglet de ce navigateur : repris aussitôt, pour ne pas l'écraser ensuite
	useEffect(() => {
		if (!restored) return;
		const onStorage = (event: StorageEvent) => {
			if (event.key !== STORAGE_KEY || event.newValue === null) return;
			try {
				const saved = JSON.parse(event.newValue);
				if (!Array.isArray(saved)) return;
				const next = saved.filter((i): i is string => typeof i === 'string').slice(0, MAX_INGREDIENTS);
				// L'autre onglet l'enregistre aussi sur le compte : inutile de le réécrire d'ici
				if (accountUid) lastSaved.current = JSON.stringify(next);
				setIngredients(next);
			} catch {
				// Valeur illisible : on garde le frigo affiché
			}
		};
		window.addEventListener('storage', onStorage);
		return () => window.removeEventListener('storage', onStorage);
	}, [restored, accountUid]);

	// Retour sur l'onglet (connecté) : le frigo a pu changer ailleurs (téléphone, « Ranger au frigo »…)
	useEffect(() => {
		if (!accountUid) return;
		let cancelled = false;
		const refresh = () => {
			if (document.visibilityState !== 'visible') return;
			import('@/lib/services/fridge.service')
				.then(({ getAccountFridge }) => getAccountFridge(accountUid))
				.then((account) => {
					if (cancelled || !account) return;
					// Un changement d'ici pas encore enregistré l'emporte : il sera écrit dans un instant
					if (JSON.stringify(ingredientsRef.current) !== lastSaved.current) return;
					const next = account.slice(0, MAX_INGREDIENTS);
					const json = JSON.stringify(next);
					if (json === lastSaved.current) return;
					lastSaved.current = json;
					setIngredients(next);
				})
				.catch((error) => console.error('Frigo du compte non relu :', error));
		};
		document.addEventListener('visibilitychange', refresh);
		window.addEventListener('focus', refresh);
		return () => {
			cancelled = true;
			document.removeEventListener('visibilitychange', refresh);
			window.removeEventListener('focus', refresh);
		};
	}, [accountUid]);

	// Lien « /frigo?ajouter=Œufs,Crème » (guide anti-gaspi) : ingrédients ajoutés au frigo, une fois
	// celui de l'appareil et celui du compte chargés (sinon la synchronisation les effacerait)
	const linkIngredients = useRef<string[] | null>(null);
	useEffect(() => {
		const param = new URLSearchParams(window.location.search).get('ajouter');
		if (param) linkIngredients.current = param.split(',').map((i) => i.trim()).filter(Boolean).slice(0, MAX_INGREDIENTS);
	}, []);
	useEffect(() => {
		const toAdd = linkIngredients.current;
		if (!toAdd || !restored || authLoading) return;
		if (uid && accountUid !== uid && !accountError) return;
		linkIngredients.current = null;
		window.history.replaceState(null, '', window.location.pathname);
		const before = ingredientsRef.current;
		const next = mergeFridges(before, toAdd);
		const added = next.length - before.length;
		setIngredients(next);
		if (added > 0) trackEvent('fridge_add');
		showToast({
			severity: added < toAdd.length && next.length >= MAX_INGREDIENTS ? 'warn' : 'success',
			summary: 'Ajouté au frigo',
			detail: added > 0
				? `${added} ingrédient${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''} : retirez d'un clic ceux que vous n'avez pas`
				: 'Ces ingrédients étaient déjà dans votre frigo'
		});
	}, [restored, authLoading, uid, accountUid, accountError, showToast]);

	// Recettes recalculées à chaque changement (petit délai pour grouper les ajouts rapides)
	useEffect(() => {
		if (!restored) return;
		if (ingredients.length === 0) {
			setResults({ status: 'idle' });
			return;
		}
		setResults({ status: 'loading' });
		const controller = new AbortController();
		const timer = setTimeout(() => {
			const query = ingredients.map((i) => `i=${encodeURIComponent(i)}`).join('&');
			fetch(`/api/frigo?${query}`, { signal: controller.signal })
				.then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
				.then((data: { suggestions: CollectionSuggestion[] }) => setResults({ status: 'ready', suggestions: data.suggestions }))
				.catch((error) => {
					if (controller.signal.aborted) return;
					console.error('Recettes du frigo indisponibles :', error);
					setResults({ status: 'error' });
				});
		}, 250);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [ingredients, restored]);

	const addIngredient = (raw: string) => {
		const name = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_LENGTH);
		if (!name) return;
		const key = ingredientNameKey(name);
		setIngredients((current) =>
			current.length >= MAX_INGREDIENTS || current.some((i) => ingredientNameKey(i) === key) ? current : [...current, name]
		);
		setInput('');
	};

	const removeIngredient = (name: string) => {
		setIngredients((current) => current.filter((i) => i !== name));
	};

	const handleSubmit = (event: React.FormEvent) => {
		event.preventDefault();
		// Une saisie compte pour un ajout, même avec plusieurs ingrédients
		if (input.trim()) trackEvent('fridge_add');
		// « poireaux, crème » : plusieurs ingrédients d'un coup
		input.split(/[,;]/).forEach(addIngredient);
	};

	/**
	 * « Je l'ai cuisinée » : les ingrédients du frigo utilisés par la recette, tous cochés au départ
	 * (on décoche ce qui n'a pas été fini, comme un reste de farine).
	 */
	const [cooked, setCooked] = useState<{ recipeId: string; selected: string[] } | null>(null);

	const startCooked = (s: CollectionSuggestion) => {
		setCooked({ recipeId: s.recetteId, selected: fridgeItemsUsedBy(ingredients, s.sharedIngredients) });
	};

	const toggleCookedItem = (name: string, checked: boolean) => {
		setCooked((current) => current && {
			...current,
			selected: checked ? [...current.selected, name] : current.selected.filter((i) => i !== name)
		});
	};

	const confirmCooked = () => {
		if (!cooked || cooked.selected.length === 0) return;
		const removed = new Set(cooked.selected);
		setIngredients((current) => current.filter((i) => !removed.has(i)));
		setCooked(null);
		trackEvent('fridge_cooked');
		showToast({
			severity: 'success',
			summary: 'Bon appétit !',
			detail: `${removed.size} ingrédient${removed.size > 1 ? 's' : ''} retiré${removed.size > 1 ? 's' : ''} du frigo`
		});
	};

	const full = ingredients.length >= MAX_INGREDIENTS;

	return (
		<div className="fridge-search">
			<form className="fridge-form" onSubmit={handleSubmit}>
				<label htmlFor="fridge-input" className="fridge-label">Dans mon frigo</label>
				<div className="fridge-input-row">
					<input
						id="fridge-input"
						type="text"
						list="fridge-known-ingredients"
						value={input}
						onChange={(e) => setInput(e.target.value)}
						placeholder={full ? 'Frigo plein : retirez un ingrédient' : 'Ex. poireaux, crème fraîche…'}
						autoComplete="off"
						maxLength={MAX_LENGTH * 3}
						disabled={full}
					/>
					<button type="submit" className="fridge-add" disabled={!input.trim() || full}>
						<span className="pi pi-plus" aria-hidden="true"></span>
						Ajouter
					</button>
				</div>
				<datalist id="fridge-known-ingredients">
					{knownIngredients.map((name) => <option key={name} value={name} />)}
				</datalist>
			</form>

			{ingredients.length > 0 ? (
				<div className="fridge-chips">
					<ul aria-label="Ingrédients de mon frigo">
						{ingredients.map((name) => (
							<li key={name}>
								{name}
								<button type="button" aria-label={`Retirer ${name}`} onClick={() => removeIngredient(name)}>
									<span className="pi pi-times" aria-hidden="true"></span>
								</button>
							</li>
						))}
					</ul>
					<button type="button" className="fridge-clear" onClick={() => setIngredients([])}>
						Vider le frigo
					</button>
				</div>
			) : (
				restored && (
					<div className="fridge-examples">
						<span>Par exemple :</span>
						{EXAMPLES.map((name) => (
							<button key={name} type="button" onClick={() => { addIngredient(name); trackEvent('fridge_add'); }}>
								<span className="pi pi-plus" aria-hidden="true"></span>
								{name}
							</button>
						))}
					</div>
				)
			)}

			{restored && !authLoading && (
				<p className="fridge-account">
					{accountError ? (
						<>
							<span className="pi pi-exclamation-circle" aria-hidden="true"></span>
							Frigo gardé sur cet appareil : l&apos;enregistrement sur votre compte a échoué, il sera retenté au prochain changement.
						</>
					) : uid ? (
						accountUid === uid && (
							<>
								<span className="pi pi-cloud" aria-hidden="true"></span>
								Enregistré sur votre compte : retrouvez-le sur tous vos appareils.
							</>
						)
					) : (
						<>
							<span className="pi pi-cloud" aria-hidden="true"></span>
							<Link href={`/login?redirect=${encodeURIComponent(pathname || '/frigo')}`}>Connectez-vous</Link>
							{' '}pour retrouver votre frigo sur tous vos appareils.
						</>
					)}
				</p>
			)}

			<section className="fridge-results" aria-live="polite" aria-busy={results.status === 'loading'}>
				{results.status === 'loading' && (
					<p className="fridge-status">
						<span className="pi pi-spin pi-spinner" aria-hidden="true"></span> Recherche des recettes…
					</p>
				)}
				{results.status === 'error' && (
					<p className="fridge-status">Impossible de chercher les recettes pour le moment. Réessayez dans un instant.</p>
				)}
				{results.status === 'ready' && results.suggestions.length === 0 && (
					<p className="fridge-status">
						Aucune recette n&apos;utilise encore ces ingrédients ensemble. Essayez d&apos;en ajouter d&apos;autres,
						ou un nom plus simple (« crème » plutôt que « crème liquide entière »).
					</p>
				)}
				{results.status === 'ready' && results.suggestions.length > 0 && (
					<>
						<h2 className="fridge-results-title">
							{results.suggestions.length} recette{results.suggestions.length > 1 ? 's' : ''} pour vous
						</h2>
						<div className="fridge-grid">
							{results.suggestions.map((s) => (
								<div key={s.recetteId} className="fridge-card">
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
									<div className="fridge-match">
										<p className="fridge-have">
											<span className="pi pi-check" aria-hidden="true"></span>
											Vous avez : {s.sharedIngredients.join(', ')}
										</p>
										<p className={`fridge-missing${s.missingCount === 0 ? ' is-complete' : ''}`}>
											{s.missingCount === 0 ? (
												<>
													<span className="pi pi-star" aria-hidden="true"></span>
													Rien à acheter
												</>
											) : (
												<>
													<span className="pi pi-shopping-cart" aria-hidden="true"></span>
													À acheter ({s.missingCount}) : {s.missingIngredients.join(', ')}
												</>
											)}
										</p>
									</div>
									{cooked?.recipeId === s.recetteId ? (
										<fieldset className="fridge-cooked">
											<legend>Retirer du frigo ce que vous avez utilisé :</legend>
											<div className="fridge-cooked-items">
												{fridgeItemsUsedBy(ingredients, s.sharedIngredients).map((name) => (
													<label key={name}>
														<input
															type="checkbox"
															checked={cooked.selected.includes(name)}
															onChange={(e) => toggleCookedItem(name, e.target.checked)}
														/>
														{name}
													</label>
												))}
											</div>
											<div className="fridge-actions">
												<button
													type="button"
													className="fridge-action fridge-action-primary"
													onClick={confirmCooked}
													disabled={cooked.selected.length === 0}
												>
													<span className="pi pi-check" aria-hidden="true"></span>
													Retirer du frigo
												</button>
												<button type="button" className="fridge-action" onClick={() => setCooked(null)}>
													Annuler
												</button>
											</div>
										</fieldset>
									) : (
										<div className="fridge-actions">
											{fridgeItemsUsedBy(ingredients, s.sharedIngredients).length > 0 && (
												<button type="button" className="fridge-action" onClick={() => startCooked(s)}>
													<span className="pi pi-check-circle" aria-hidden="true"></span>
													Je l&apos;ai cuisinée
												</button>
											)}
											{user && s.missingCount > 0 && (
												<button
													type="button"
													className="fridge-action"
													onClick={() => addMissingToShoppingList(s)}
													disabled={Boolean(shopping[s.recetteId])}
												>
													<span
														className={`pi ${shopping[s.recetteId] === 'done' ? 'pi-check' : shopping[s.recetteId] === 'pending' ? 'pi-spin pi-spinner' : 'pi-shopping-cart'}`}
														aria-hidden="true"
													></span>
													{shopping[s.recetteId] === 'done' ? 'Sur la liste de course' : 'Ajouter ce qui manque à la liste'}
												</button>
											)}
											{user && (
												<button type="button" className="fridge-action" onClick={() => setPickerRecipeId(s.recetteId)}>
													<span className="pi pi-bookmark" aria-hidden="true"></span>
													Ajouter à une collection
												</button>
											)}
										</div>
									)}
								</div>
							))}
						</div>
					</>
				)}
			</section>

			{user && pickerRecipeId && (
				<CollectionPicker userId={user.uid} recipeId={pickerRecipeId} onClose={() => setPickerRecipeId(null)} />
			)}
		</div>
	);
}
