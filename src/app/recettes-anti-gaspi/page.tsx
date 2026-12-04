import type { Metadata } from 'next';
import Link from 'next/link';
import Breadcrumb from '@/components/layout/Breadcrumb/Breadcrumb';
import '@/components/layout/Breadcrumb/Breadcrumb.css';
import Recette from '@/components/features/Recette/Recette';
import { getFridgeSuggestions, type CollectionSuggestion } from '@/lib/server/collection-suggestions';
import { SITE_URL, serializeJsonLd } from '@/lib/server/recipes';
import { fridgeItemsUsedBy } from '@/lib/utils/fridge';
import './recettes-anti-gaspi.css';

// Recettes proposées recalculées au plus toutes les 10 minutes (comme la page frigo)
export const revalidate = 600;

const PATH = '/recettes-anti-gaspi';

export const metadata: Metadata = {
	title: 'Recettes anti-gaspi : que cuisiner avec ses restes ?',
	description:
		'Œufs, crème, lardons, pommes de terre, pain ou chocolat : des idées de recettes traditionnelles pour finir ce qui reste dans le frigo, et une recherche par ingrédients.',
	alternates: { canonical: PATH },
	openGraph: {
		url: PATH,
		title: 'Recettes anti-gaspi : que cuisiner avec ses restes ? | Cuisine Artisanale',
		description: 'Des recettes pour finir ce qui reste dans le frigo, combinaison par combinaison.',
		images: [
			{
				url: `/api/og-image?title=${encodeURIComponent('Recettes anti-gaspi')}&type=${encodeURIComponent('Guide')}`,
				width: 1200,
				height: 630,
			},
		],
	},
};

/** Restes courants, choisis parce que plusieurs recettes du site les utilisent ensemble */
const COMBOS = [
	{
		title: 'Des œufs, de la crème et des lardons',
		ingredients: ['Œufs', 'Crème', 'Lardons'],
		text: 'Le trio des fins de semaine : il suffit d’une pâte ou de pâtes pour un vrai repas.',
	},
	{
		title: 'Des pommes de terre, un oignon et des lardons',
		ingredients: ['Pommes de terre', 'Oignon', 'Lardons'],
		text: 'Avec un reste de fromage, c’est déjà un plat de montagne.',
	},
	{
		title: 'De la farine, du lait et des œufs',
		ingredients: ['Farine', 'Lait', 'Œufs'],
		text: 'Les bases du placard suffisent pour un goûter ou un dessert, sans rien acheter.',
	},
	{
		title: 'Du chocolat, des œufs et du beurre',
		ingredients: ['Chocolat', 'Œufs', 'Beurre'],
		text: 'Une tablette entamée et quelques œufs : de quoi faire un dessert pour tout le monde.',
	},
	{
		title: 'Du bœuf, des carottes et un oignon',
		ingredients: ['Bœuf', 'Carottes', 'Oignon'],
		text: 'Les plats mijotés aiment les morceaux à braiser et les légumes qui ont un peu attendu.',
	},
	{
		title: 'Des pommes, du beurre et du sucre',
		ingredients: ['Pommes', 'Beurre', 'Sucre'],
		text: 'Des pommes un peu fripées sont parfaites cuites : elles tiennent mieux et sont plus sucrées.',
	},
];

/** Recettes montrées par combinaison */
const PER_COMBO = 3;

const TIPS = [
	{ icon: 'pi pi-box', text: 'Notez ce qu’il reste dans le frigo avant de faire les courses : la page frigo s’en souvient pour vous.' },
	{ icon: 'pi pi-sort-amount-down', text: 'Rangez devant ce qui doit être fini en premier, et derrière les achats du jour.' },
	{ icon: 'pi pi-clone', text: 'Choisissez des recettes de la semaine qui partagent leurs ingrédients : un pot de crème sert deux fois.' },
	{ icon: 'pi pi-check-square', text: 'Ne rachetez pas ce que vous avez déjà : la liste de course décoche ce qui est au frigo.' },
];

const FAQ = [
	{
		question: 'Comment trouver une recette avec ce que j’ai dans le frigo ?',
		answer:
			'Sur la page frigo, ajoutez les ingrédients que vous avez : les recettes qui en utilisent le plus sont proposées en premier, avec ce qu’il reste à acheter. Sel, poivre, eau et huile sont considérés comme toujours dans le placard.',
	},
	{
		question: 'Que faire avec des restes de crème, d’œufs ou de lardons ?',
		answer:
			'Une quiche lorraine ou des pâtes à la carbonara utilisent les trois. Les œufs seuls se finissent aussi en crêpes, en pancakes ou en dessert au chocolat.',
	},
	{
		question: 'Comment éviter de jeter de la nourriture chaque semaine ?',
		answer:
			'Prévoyez vos repas à l’avance avec des recettes qui partagent leurs ingrédients, faites une seule liste de courses sans racheter ce que vous avez déjà, et cuisinez d’abord ce qui doit être fini.',
	},
];

const frigoLink = (ingredients: string[]) => `/frigo?ajouter=${encodeURIComponent(ingredients.join(','))}`;

export default async function RecettesAntiGaspiPage() {
	const suggestionsByCombo = await Promise.all(
		COMBOS.map((combo) =>
			getFridgeSuggestions(combo.ingredients).catch((error): CollectionSuggestion[] => {
				console.error('Recettes anti-gaspi indisponibles :', error);
				return [];
			})
		)
	);
	// Seules les recettes qui utilisent l'ingrédient principal (le premier) comptent : un clafoutis aux
	// cerises partage le beurre et le sucre, mais ne finit pas les pommes.
	// Une recette n'apparaît qu'une fois sur la page : la combinaison suivante prend la recette d'après.
	// Une combinaison sans recette n'est pas affichée.
	const shown = new Set<string>();
	const combos = COMBOS.map((combo, i) => {
		const recipes = suggestionsByCombo[i]
			.filter((s) => !shown.has(s.recetteId) && fridgeItemsUsedBy([combo.ingredients[0]], s.sharedIngredients).length > 0)
			.slice(0, PER_COMBO);
		recipes.forEach((s) => shown.add(s.recetteId));
		return { ...combo, recipes };
	}).filter((combo) => combo.recipes.length > 0);

	const faqJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: FAQ.map(({ question, answer }) => ({
			'@type': 'Question',
			name: question,
			acceptedAnswer: { '@type': 'Answer', text: answer },
		})),
	};

	const breadcrumbJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{ '@type': 'ListItem', position: 1, name: 'Accueil', item: `${SITE_URL}/` },
			{ '@type': 'ListItem', position: 2, name: 'Recettes anti-gaspi', item: `${SITE_URL}${PATH}` },
		],
	};

	return (
		<div className="anti-gaspi-page">
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }} />
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }} />
			<Breadcrumb />

			<header className="anti-gaspi-hero">
				<h1>Recettes anti-gaspi : que cuisiner avec ses restes ?</h1>
				<p>
					Quelques œufs, un fond de crème, des pommes qui attendent : voici des recettes traditionnelles pour
					finir ce qui reste, combinaison par combinaison. Vos propres restes ne sont pas dans la liste ?
					Indiquez-les sur la page frigo.
				</p>
				<Link href="/frigo" className="anti-gaspi-cta">
					<span className="pi pi-box" aria-hidden="true"></span>
					Chercher avec mes ingrédients
				</Link>
			</header>

			{combos.map((combo, index) => (
				<section key={combo.title} className="anti-gaspi-combo" aria-labelledby={`anti-gaspi-combo-${index}`}>
					<div className="anti-gaspi-combo-head">
						<div>
							<h2 id={`anti-gaspi-combo-${index}`}>{combo.title}</h2>
							<p>{combo.text}</p>
						</div>
						<Link href={frigoLink(combo.ingredients)} className="anti-gaspi-combo-link">
							Toutes les idées avec ces ingrédients
							<span className="pi pi-arrow-right" aria-hidden="true"></span>
						</Link>
					</div>
					<div className="anti-gaspi-grid">
						{combo.recipes.map((s) => (
							<div key={s.recetteId} className="anti-gaspi-card">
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
								{s.missingCount === 0 ? (
									<p className="anti-gaspi-missing is-complete">Rien d’autre à acheter</p>
								) : (
									<p className="anti-gaspi-missing">
										Il faut aussi : {s.missingIngredients.slice(0, 4).join(', ')}
										{s.missingCount > 4 ? ` et ${s.missingCount - 4} autre${s.missingCount - 4 > 1 ? 's' : ''}` : ''}
									</p>
								)}
							</div>
						))}
					</div>
				</section>
			))}

			<section aria-labelledby="anti-gaspi-tips">
				<h2 id="anti-gaspi-tips">Moins jeter, semaine après semaine</h2>
				<ul className="anti-gaspi-tips">
					{TIPS.map((tip) => (
						<li key={tip.text}>
							<span className={tip.icon} aria-hidden="true"></span>
							{tip.text}
						</li>
					))}
				</ul>
				<p className="anti-gaspi-more">
					Pour aller plus loin : <Link href="/planifier-ma-semaine">planifier sa semaine de repas, sans gaspiller</Link>.
				</p>
			</section>

			<section aria-labelledby="anti-gaspi-faq">
				<h2 id="anti-gaspi-faq">Questions fréquentes</h2>
				<dl className="anti-gaspi-faq">
					{FAQ.map(({ question, answer }) => (
						<div key={question}>
							<dt>{question}</dt>
							<dd>{answer}</dd>
						</div>
					))}
				</dl>
			</section>
		</div>
	);
}
