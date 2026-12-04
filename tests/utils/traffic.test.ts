import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIENT_EVENTS, EVENT_LABELS, FEATURE_EVENTS, landingPageOf } from '@/lib/analytics/traffic';

test('landingPageOf : type de la page d\'arrivée', () => {
	const cases: [string, string][] = [
		['/', 'accueil'], ['/recettes', 'liste'], ['/recettes/tarte-aux-pommes', 'recette'], ['/recettes/add-recipe', 'autre'],
		['/regions/bretagne/29', 'departement'], ['/frigo', 'frigo'], ['/planifier-ma-semaine', 'guide'],
		['/recettes-anti-gaspi', 'guide'], ['/account/liste-de-course', 'carnet'], ['/about', 'autre'],
	];
	assert.deepEqual(cases.map(([path]) => landingPageOf(path)), cases.map(([, page]) => page));
});

test('chaque événement de fonction est accepté par le serveur et a un libellé', () => {
	for (const event of FEATURE_EVENTS) {
		assert.ok((CLIENT_EVENTS as readonly string[]).includes(event), event);
		assert.ok(EVENT_LABELS[event], event);
	}
});
