import type { Metadata } from 'next';
import Link from 'next/link';
import Breadcrumb from '@/components/layout/Breadcrumb/Breadcrumb';
import '@/components/layout/Breadcrumb/Breadcrumb.css';
import FridgeSearch from '@/components/features/FridgeSearch/FridgeSearch';
import { getKnownIngredientNames } from '@/lib/server/collection-suggestions';
import './frigo.css';

export const revalidate = 600;

export const metadata: Metadata = {
	title: 'Que cuisiner avec ce que j\'ai dans le frigo ?',
	description:
		'Indiquez les ingrédients que vous avez sous la main et trouvez les recettes traditionnelles qui les utilisent, avec ce qu\'il reste à acheter.',
	alternates: { canonical: '/frigo' },
	openGraph: {
		url: '/frigo',
		title: 'Que cuisiner avec ce que j\'ai dans le frigo ? | Cuisine Artisanale',
		description: 'Les recettes qui utilisent les ingrédients que vous avez déjà.',
	},
};

export default async function FrigoPage() {
	// Aide à la saisie : les ingrédients des recettes du site (liste en cache 10 min)
	const knownIngredients = await getKnownIngredientNames().catch((error) => {
		console.error('Liste des ingrédients indisponible :', error);
		return [] as string[];
	});

	return (
		<div className="frigo-page">
			<Breadcrumb />

			<header className="frigo-header">
				<h1>Que cuisiner avec ce que j&apos;ai dans le frigo ?</h1>
				<p>
					Ajoutez les ingrédients que vous avez sous la main : on vous propose les recettes qui en utilisent
					le plus, avec ce qu&apos;il reste à acheter. Sel, poivre, eau et huile sont considérés comme toujours
					dans le placard.
				</p>
				<p className="frigo-header-more">
					Besoin d&apos;idées ? <Link href="/recettes-anti-gaspi">Recettes anti-gaspi pour les restes les plus courants</Link>
				</p>
			</header>

			<FridgeSearch knownIngredients={knownIngredients} />
		</div>
	);
}
