"use client";
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/config/firebase';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import { useUnits } from '@/hooks/useUnits';
import RequireEmailVerification from '@/components/ui/RequireEmailVerification/RequireEmailVerification';
import { getCollection } from '@/lib/services/collections.service';
import { trackEvent } from '@/lib/analytics/track';
import { AISLES, groupByAisle, guessAisle, type AisleId } from '@/lib/utils/aisles';
import { fridgeItemFor } from '@/lib/utils/fridge';
import { ingredientNameKey } from '@/lib/utils/ingredient-name';
import { portionsFactor, portionsLabel, portionsOf } from '@/lib/utils/portions';
import { mergeShoppingItems } from '@/lib/utils/shopping-merge';
import { formatAmount } from '@/lib/utils/units';
import { WEEK_DAYS, type RecipeCollection } from '@/types/collection.types';
import type { ShoppingListItem } from '@/types/shopping.types';
import type { Recipe } from '@/types';
import './imprimer.css';

type State =
	| { status: 'loading' }
	| { status: 'missing' }
	| { status: 'error' }
	| { status: 'ready'; collection: RecipeCollection; recipes: Recipe[] };

/** Ce qui sert à ranger et annoter la liste ; chaque lecture peut échouer sans bloquer l'impression */
interface ListContext {
	fridge: string[];
	catalogAisles: Map<string, AisleId>;
	aisleChoices: Map<string, AisleId>;
}

/**
 * Menu de la semaine à imprimer : les recettes jour par jour, puis les courses de toute
 * la collection (quantités ajustées aux portions), rangées par rayon.
 */
export default function PrintWeekMenuPage() {
	const params = useParams<{ id: string }>();
	const collectionId = params?.id || '';
	const { user } = useAuth();
	const { index } = useUnits();
	const uid = user?.uid;
	const [state, setState] = useState<State>({ status: 'loading' });
	const [context, setContext] = useState<ListContext>(() => ({ fridge: [], catalogAisles: new Map(), aisleChoices: new Map() }));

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

		(async () => {
			const [fridge, catalogAisles, aisleChoices] = await Promise.all([
				import('@/lib/services/fridge.service').then(({ getCurrentFridge }) => getCurrentFridge(uid)).catch(() => []),
				import('@/lib/services/ingredient-catalog.service').then(({ getCatalogAisles }) => getCatalogAisles()).catch(() => new Map<string, AisleId>()),
				import('@/lib/services/aisle-choices.service').then(({ getAisleChoices }) => getAisleChoices(uid)).catch(() => new Map<string, AisleId>()),
			]);
			if (!cancelled) setContext({ fridge, catalogAisles, aisleChoices });
		})();

		return () => { cancelled = true; };
	}, [uid, collectionId]);

	// Compte les impressions, par le bouton comme par Ctrl+P (une fois par page ouverte)
	useEffect(() => {
		let counted = false;
		const onBeforePrint = () => {
			if (counted) return;
			counted = true;
			trackEvent('menu_print');
		};
		window.addEventListener('beforeprint', onBeforePrint);
		return () => window.removeEventListener('beforeprint', onBeforePrint);
	}, []);

	const recipes = state.status === 'ready' ? state.recipes : null;
	const portions = state.status === 'ready' ? state.collection.portions : undefined;

	// Même fusion que la vraie liste de course : un ingrédient par ligne, quantités additionnées
	const aisleGroups = useMemo(() => {
		if (!recipes) return [];
		const items: ShoppingListItem[] = recipes.flatMap((recipe) => {
			const factor = portionsFactor(recipe, portions?.[recipe.id]);
			return recipe.recipeParts.flatMap((part) => part.ingredients).map((ing, i) => {
				const a = formatAmount(ing.quantity, index, { unit: ing.unit, unitId: ing.unitId, factor });
				return {
					id: `${recipe.id}-${i}`,
					name: ing.name,
					checked: false,
					createdAt: new Date(),
					...(a.quantity ? { quantity: a.quantity } : {}),
					...(a.unit ? { unit: a.unit } : {}),
					...(a.unitId ? { unitId: a.unitId } : {}),
				};
			});
		});
		const merged = mergeShoppingItems([], items, index);
		const { catalogAisles, aisleChoices } = context;
		return groupByAisle(merged, (item) => {
			const key = ingredientNameKey(item.name);
			return aisleChoices.get(key) ?? catalogAisles.get(key) ?? guessAisle(item.name);
		});
	}, [recipes, portions, index, context]);

	if (state.status === 'loading') {
		return (
			<RequireEmailVerification>
				<p className="week-print-status">
					<i className="pi pi-spin pi-spinner" aria-hidden="true"></i> Préparation du menu…
				</p>
			</RequireEmailVerification>
		);
	}

	if (state.status !== 'ready') {
		return (
			<RequireEmailVerification>
				<div className="week-print">
					<p className="week-print-status">
						{state.status === 'missing' ? 'Cette collection n\'existe plus.' : 'Impossible de charger la collection.'}
					</p>
					<Link href="/account/collections" className="week-print-back">Mes collections</Link>
				</div>
			</RequireEmailVerification>
		);
	}

	const { collection } = state;
	const dayOf = (recipeId: string): number | null => {
		const day = collection.plan?.[recipeId];
		return typeof day === 'number' && day >= 0 && day < WEEK_DAYS.length ? day : null;
	};
	const unplanned = state.recipes.filter((r) => dayOf(r.id) === null);
	const recipeLine = (r: Recipe) => (
		<li key={r.id}>
			{r.title}
			{portionsFactor(r, portions?.[r.id]) !== 1 || r.servings ? (
				<span className="week-print-portions"> · {portionsLabel(r, portionsOf(r, portions?.[r.id]))}</span>
			) : null}
		</li>
	);
	const itemCount = aisleGroups.reduce((n, g) => n + g.items.length, 0);

	return (
		<RequireEmailVerification>
			<div className="week-print">
				<div className="week-print-toolbar">
					<Link href={`/account/collections/${collection.id}`} className="week-print-back">
						<i className="pi pi-arrow-left" aria-hidden="true"></i> Retour à la collection
					</Link>
					<button type="button" className="week-print-button" onClick={() => window.print()}>
						<i className="pi pi-print" aria-hidden="true"></i> Imprimer
					</button>
				</div>

				<header className="week-print-header">
					<h1>{collection.name}</h1>
					<p>Menu de la semaine et liste de course</p>
				</header>

				<section aria-labelledby="week-print-menu">
					<h2 id="week-print-menu">Menu</h2>
					<ol className="week-print-days">
						{WEEK_DAYS.map((day, i) => {
							const ofDay = state.recipes.filter((r) => dayOf(r.id) === i);
							return (
								<li key={day}>
									<span className="week-print-day">{day}</span>
									{ofDay.length === 0 ? <span className="week-print-none">—</span> : <ul>{ofDay.map(recipeLine)}</ul>}
								</li>
							);
						})}
						{unplanned.length > 0 && (
							<li>
								<span className="week-print-day">Sans jour</span>
								<ul>{unplanned.map(recipeLine)}</ul>
							</li>
						)}
					</ol>
				</section>

				{itemCount > 0 && (
					<section aria-labelledby="week-print-list">
						<h2 id="week-print-list">Liste de course</h2>
						{context.fridge.length > 0 && aisleGroups.some((g) => g.items.some((item) => fridgeItemFor(context.fridge, item.name))) && (
							<p className="week-print-note">Les ingrédients marqués « au frigo » y sont déjà : vérifiez s&apos;il en reste assez.</p>
						)}
						<div className="week-print-aisles">
							{aisleGroups.map(({ aisle, items }) => (
								<div key={aisle.id} className="week-print-aisle">
									<h3>{AISLES.find((a) => a.id === aisle.id)?.label}</h3>
									<ul>
										{items.map((item) => {
											const amount = item.quantity ? formatAmount(item.quantity, index, { unit: item.unit, unitId: item.unitId }).text : '';
											const inFridge = Boolean(fridgeItemFor(context.fridge, item.name));
											return (
												<li key={item.id} className={inFridge ? 'is-in-fridge' : undefined}>
													<span className="week-print-box" aria-hidden="true"></span>
													<span>
														{item.name}
														{amount && <span className="week-print-amount"> {amount}</span>}
														{inFridge && <span className="week-print-fridge"> (au frigo)</span>}
													</span>
												</li>
											);
										})}
									</ul>
								</div>
							))}
						</div>
					</section>
				)}

				<p className="week-print-footer">cuisine-artisanale.fr</p>
			</div>
		</RequireEmailVerification>
	);
}
