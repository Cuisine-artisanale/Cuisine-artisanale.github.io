import type { Metadata } from 'next';
import Link from 'next/link';
import Breadcrumb from '@/components/layout/Breadcrumb/Breadcrumb';
import '@/components/layout/Breadcrumb/Breadcrumb.css';
import { SITE_URL, serializeJsonLd } from '@/lib/server/recipes';
import './planifier-ma-semaine.css';

const COLLECTIONS_URL = '/account/collections';

export const metadata: Metadata = {
	title: 'Planifier ses repas de la semaine sans gaspiller',
	description:
		'Choisissez vos recettes, répartissez-les sur la semaine, faites une seule liste de courses sans doublon, puis cuisinez ce qui reste dans le frigo.',
	alternates: { canonical: '/planifier-ma-semaine' },
	openGraph: {
		url: '/planifier-ma-semaine',
		title: 'Planifier ses repas de la semaine sans gaspiller | Cuisine Artisanale',
		description: 'Des recettes qui partagent leurs ingrédients, une liste de courses unique, un frigo qui se vide.',
		images: [
			{
				url: `/api/og-image?title=${encodeURIComponent('Planifier sa semaine sans gaspiller')}&type=${encodeURIComponent('Guide')}`,
				width: 1200,
				height: 630,
			},
		],
	},
};

const STEPS = [
	{
		icon: 'pi pi-bookmark',
		title: 'Rassemblez vos recettes',
		text: "Sur la fiche d'une recette, le bouton « Collection » la range dans une collection : « À faire », ou une collection à vous, comme « Semaine du lundi ». La collection propose ensuite des recettes qui réutilisent ses ingrédients.",
		link: { href: '/recettes', label: 'Parcourir les recettes' },
	},
	{
		icon: 'pi pi-calendar',
		title: 'Organisez la semaine',
		text: "Dans la collection, attribuez un jour à chaque recette et le nombre de personnes. L'encadré « Ingrédients partagés » montre ce que plusieurs recettes ont en commun, quantités additionnées.",
		link: { href: COLLECTIONS_URL, label: 'Mes collections' },
	},
	{
		icon: 'pi pi-shopping-cart',
		title: 'Faites une seule liste de courses',
		text: "« Tout ajouter à la liste de course » envoie les ingrédients de toutes les recettes, ajustés aux portions. Un même ingrédient n'apparaît qu'une fois, avec la quantité totale.",
		link: { href: '/account/liste-de-course', label: 'Ma liste de course' },
	},
	{
		icon: 'pi pi-box',
		title: 'Rangez au frigo, cuisinez les restes',
		text: "Au retour des courses, « Ranger au frigo » y place les articles cochés. La page frigo propose alors les recettes qui utilisent ce que vous avez ; une fois le plat cuisiné, « Je l'ai cuisinée » retire du frigo ce qui a servi.",
		link: { href: '/frigo', label: 'Mon frigo' },
	},
];

const BENEFITS = [
	{ icon: 'pi pi-sync', text: 'Des recettes qui partagent leurs ingrédients' },
	{ icon: 'pi pi-list', text: 'Une liste de courses unique, sans doublon' },
	{ icon: 'pi pi-users', text: 'Les quantités ajustées au nombre de convives' },
	{ icon: 'pi pi-mobile', text: 'Liste et frigo retrouvés sur tous vos appareils' },
];

const FAQ = [
	{
		question: 'Faut-il un compte ?',
		answer:
			"Oui pour les collections et la liste de courses : un compte gratuit les garde pour vous. La page frigo fonctionne sans compte, mais le frigo reste alors sur l'appareil ; connecté, vous le retrouvez partout.",
	},
	{
		question: 'Comment éviter d\'acheter deux fois la même chose ?',
		answer:
			"La liste de courses additionne les quantités d'un même ingrédient (500 g et 1 kg de farine donnent 1,5 kg) et vous prévient si les ingrédients d'une recette y sont déjà.",
	},
	{
		question: 'Et si l\'on n\'est pas le même nombre à chaque repas ?',
		answer:
			"Chaque recette d'une collection a son propre nombre de personnes, et « Pour combien de personnes ? » les règle toutes d'un coup. La liste de courses suit ces quantités.",
	},
	{
		question: 'Que faire des ingrédients qui restent ?',
		answer:
			"Ajoutez-les à votre frigo : la page frigo classe les recettes selon la part de leurs ingrédients que vous avez déjà. Après le repas, « Je l'ai cuisinée » retire les ingrédients utilisés ; décochez ceux qui ne sont pas finis, comme un reste de farine. Sel, poivre, eau et huile sont considérés comme toujours dans le placard.",
	},
];

export default function PlanifierMaSemainePage() {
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
			{ '@type': 'ListItem', position: 2, name: 'Planifier ma semaine', item: `${SITE_URL}/planifier-ma-semaine` },
		],
	};

	return (
		<div className="planning-guide-page">
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }} />
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }} />
			<Breadcrumb />

			<header className="planning-guide-hero">
				<h1>Planifier sa semaine de repas, sans gaspiller</h1>
				<p>
					Choisissez des recettes qui partagent leurs ingrédients, faites une seule liste de courses, puis
					cuisinez ce qui reste dans le frigo : moins d&apos;achats, moins de restes oubliés.
				</p>
				<Link href={COLLECTIONS_URL} className="planning-guide-cta">
					<span className="pi pi-calendar-plus" aria-hidden="true"></span>
					Préparer ma semaine
				</Link>
			</header>

			<section aria-labelledby="planning-guide-steps">
				<h2 id="planning-guide-steps">En quatre étapes</h2>
				<ol className="planning-guide-steps">
					{STEPS.map((step, index) => (
						<li key={step.title}>
							<div className="planning-guide-step-head">
								<span className="planning-guide-step-number" aria-hidden="true">{index + 1}</span>
								<span className={step.icon} aria-hidden="true"></span>
							</div>
							<h3>{step.title}</h3>
							<p>{step.text}</p>
							<Link href={step.link.href} className="planning-guide-step-link">
								{step.link.label}
								<span className="pi pi-arrow-right" aria-hidden="true"></span>
							</Link>
						</li>
					))}
				</ol>
			</section>

			<section aria-labelledby="planning-guide-benefits">
				<h2 id="planning-guide-benefits">Ce que vous y gagnez</h2>
				<ul className="planning-guide-benefits">
					{BENEFITS.map((benefit) => (
						<li key={benefit.text}>
							<span className={benefit.icon} aria-hidden="true"></span>
							{benefit.text}
						</li>
					))}
				</ul>
			</section>

			<section aria-labelledby="planning-guide-faq">
				<h2 id="planning-guide-faq">Questions fréquentes</h2>
				<dl className="planning-guide-faq">
					{FAQ.map(({ question, answer }) => (
						<div key={question}>
							<dt>{question}</dt>
							<dd>{answer}</dd>
						</div>
					))}
				</dl>
			</section>

			<p className="planning-guide-footer">
				<Link href={COLLECTIONS_URL} className="planning-guide-cta">Créer ma première collection</Link>
				<Link href="/frigo" className="planning-guide-secondary">
					Ou partir de ce que j&apos;ai dans le frigo
				</Link>
				<Link href="/recettes-anti-gaspi" className="planning-guide-secondary">
					Des recettes anti-gaspi pour les restes
				</Link>
			</p>
		</div>
	);
}
