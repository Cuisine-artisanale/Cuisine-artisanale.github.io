/**
 * Rayons du magasin, pour ranger la liste de course dans l'ordre où l'on fait ses courses.
 */

export type AisleId =
	| 'fruits-legumes'
	| 'boulangerie'
	| 'boucherie'
	| 'poissonnerie'
	| 'cremerie'
	| 'epicerie-salee'
	| 'epices'
	| 'epicerie-sucree'
	| 'boissons'
	| 'surgeles'
	| 'autres';

export interface Aisle {
	id: AisleId;
	label: string;
}

/** Dans l'ordre d'un parcours de supermarché */
export const AISLES: Aisle[] = [
	{ id: 'fruits-legumes', label: 'Fruits et légumes' },
	{ id: 'boulangerie', label: 'Boulangerie' },
	{ id: 'boucherie', label: 'Boucherie, charcuterie' },
	{ id: 'poissonnerie', label: 'Poissonnerie' },
	{ id: 'cremerie', label: 'Crèmerie, œufs, fromages' },
	{ id: 'epicerie-salee', label: 'Épicerie salée' },
	{ id: 'epices', label: 'Épices et condiments' },
	{ id: 'epicerie-sucree', label: 'Épicerie sucrée, pâtisserie' },
	{ id: 'boissons', label: 'Boissons' },
	{ id: 'surgeles', label: 'Surgelés' },
	{ id: 'autres', label: 'Autres' },
];

const AISLE_IDS = new Set<string>(AISLES.map((a) => a.id));

export function isAisleId(value: unknown): value is AisleId {
	return typeof value === 'string' && AISLE_IDS.has(value);
}

/** Mots d'un nom : minuscules, sans accents, au singulier (« Œufs » → « oeuf ») */
function nameWords(name: string): string[] {
	return name
		.toLowerCase()
		.replace(/œ/g, 'oe')
		.replace(/æ/g, 'ae')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.split(/[^a-z]+/)
		.filter(Boolean)
		.map((word) => (word.length > 3 ? word.replace(/[sx]$/, '') : word));
}

/**
 * Expressions qui l'emportent sur les mots pris un à un
 * (« Lait de coco » n'est pas au rayon crèmerie, « Pâte feuilletée » n'est pas des pâtes).
 */
const PHRASES: [AisleId, string[]][] = [
	['surgeles', ['surgele', 'surgelee', 'creme glacee']],
	['cremerie', ['pate feuilletee', 'pate brisee', 'pate sablee', 'pate a pizza', 'pate filo', 'pate phyllo', 'fromage blanc']],
	['epicerie-salee', ['lait de coco', 'creme de coco', 'pois chiche', 'haricot rouge', 'haricot blanc', 'haricot sec', 'tomate pelee', 'tomate concassee', 'tomate sechee', 'olive noire', 'olive verte', 'oignon frit', 'citron confit', 'thon a l huile', 'thon en boite', 'anchois a l huile', 'sardine a l huile']],
	['epicerie-sucree', ['raisin sec', 'abricot sec', 'fruit sec', 'fruit confit', 'creme de marron', 'pate a tartiner', 'noix de coco', 'sucre glace', 'pain d epice']],
	['fruits-legumes', ['jus de citron', 'jus de citron vert', 'pomme de terre', 'bouquet garni']],
	['epices', ['piment d espelette', 'herbe de provence', 'clou de girofle', 'ras el hanout', 'sauce soja', 'piment de cayenne', 'noix de muscade', 'aigre douce']],
	['poissonnerie', ['saint jacque', 'noix de saint jacque']],
	['boucherie', ['plat de cote', 'faux filet']],
];

/** Mots-clés par rayon : le premier mot du nom qui en fait partie décide (« Bouillon de poulet » → bouillon) */
const KEYWORDS: [AisleId, string[]][] = [
	['fruits-legumes', [
		'ail', 'oignon', 'echalote', 'carotte', 'pomme', 'poire', 'banane', 'citron', 'orange', 'clementine', 'mandarine',
		'pamplemousse', 'fraise', 'framboise', 'myrtille', 'mure', 'cassis', 'groseille', 'cerise', 'abricot', 'peche',
		'nectarine', 'prune', 'mirabelle', 'quetsche', 'raisin', 'kiwi', 'ananas', 'mangue', 'melon', 'pasteque', 'figue',
		'rhubarbe', 'tomate', 'courgette', 'aubergine', 'poivron', 'piment', 'concombre', 'salade', 'laitue', 'roquette',
		'mache', 'epinard', 'chou', 'brocoli', 'choufleur', 'poireau', 'celeri', 'fenouil', 'navet', 'radis', 'betterave',
		'potiron', 'potimarron', 'courge', 'butternut', 'champignon', 'cepe', 'girolle', 'haricot', 'pois', 'feve', 'avocat',
		'asperge', 'artichaut', 'persil', 'coriandre', 'basilic', 'ciboulette', 'menthe', 'aneth', 'estragon', 'cerfeuil',
		'thym', 'romarin', 'sauge', 'gingembre', 'patate', 'citronnelle', 'endive', 'panais', 'topinambour', 'zeste',
		'grenade', 'litchi', 'physalis', 'pousse', 'germe', 'cresson', 'blette', 'mais', 'combava',
	]],
	['boulangerie', ['pain', 'baguette', 'brioche', 'croissant', 'viennoiserie', 'focaccia', 'ciabatta', 'bun']],
	['boucherie', [
		'viande', 'poulet', 'volaille', 'dinde', 'canard', 'pintade', 'caille', 'boeuf', 'veau', 'porc', 'agneau', 'mouton',
		'lapin', 'steak', 'escalope', 'entrecote', 'bavette', 'onglet', 'paleron', 'jarret', 'gigot', 'filet mignon',
		'saucisse', 'saucisson', 'chorizo', 'jambon', 'lardon', 'bacon', 'merguez', 'chipolata', 'roti', 'magret', 'foie',
		'gesier', 'pancetta', 'coppa', 'rillette', 'andouillette', 'boudin', 'poitrine', 'echine', 'travers', 'joue', 'coq', 'chapon', 'guanciale', 'rumsteck', 'rumsteak', 'tournedos', 'saindoux', 'choucroute',
	]],
	['poissonnerie', [
		'poisson', 'saumon', 'thon', 'cabillaud', 'colin', 'merlu', 'lieu', 'sole', 'bar', 'dorade', 'daurade', 'truite',
		'sardine', 'maquereau', 'crevette', 'gamba', 'moule', 'huitre', 'jacque', 'calamar', 'encornet', 'poulpe', 'seiche',
		'crabe', 'homard', 'langoustine', 'anchois', 'hareng', 'surimi', 'morue', 'eglefin', 'haddock', 'lotte', 'raie',
		'tourteau', 'coque', 'palourde', 'saintjacque',
	]],
	['cremerie', [
		'lait', 'beurre', 'creme', 'oeuf', 'fromage', 'yaourt', 'yogourt', 'mozzarella', 'parmesan', 'gruyere', 'emmental',
		'comte', 'chevre', 'feta', 'ricotta', 'mascarpone', 'camembert', 'brie', 'roquefort', 'reblochon', 'raclette',
		'cheddar', 'burrata', 'gorgonzola', 'pecorino', 'faisselle', 'skyr', 'beaufort', 'cantal', 'tomme', 'munster',
		'mimolette', 'halloumi', 'saintmoret', 'boursin', 'kiri', 'mozarella', 'tome', 'tofu',
	]],
	['epicerie-salee', [
		'pate', 'spaghetti', 'tagliatelle', 'penne', 'fusilli', 'macaroni', 'linguine', 'lasagne', 'nouille', 'vermicelle',
		'riz', 'semoule', 'quinoa', 'boulgour', 'lentille', 'conserve', 'bouillon', 'fond', 'huile', 'olive', 'chapelure',
		'cornichon', 'capre', 'concentre', 'coulis', 'polenta', 'couscous', 'gnocchi', 'ravioli', 'tortilla', 'wrap',
		'pesto', 'chips', 'cracker', 'tapenade', 'puree', 'panure', 'tahini', 'tahin', 'houmou',
	]],
	['epices', [
		'sel', 'poivre', 'paprika', 'cumin', 'curry', 'curcuma', 'cannelle', 'muscade', 'laurier', 'origan', 'girofle',
		'cardamome', 'safran', 'moutarde', 'ketchup', 'mayonnaise', 'vinaigre', 'sauce', 'tabasco', 'harissa', 'herbe',
		'epice', 'badiane', 'anis', 'sesame', 'nuoc', 'wasabi', 'raifort', 'vinaigrette', 'canelle', 'genievre', 'masala', 'rouille', 'aigre',
	]],
	['epicerie-sucree', [
		'sucre', 'cassonade', 'vergeoise', 'farine', 'levure', 'chocolat', 'cacao', 'miel', 'confiture', 'vanille', 'amande',
		'noisette', 'noix', 'pistache', 'pignon', 'cajou', 'datte', 'pruneau', 'cerneau', 'biscuit', 'speculoo', 'gaufrette',
		'sirop', 'caramel', 'praline', 'pralin', 'nutella', 'maizena', 'fecule', 'gelatine', 'agar', 'cereale', 'flocon',
		'avoine', 'coco', 'compote', 'meringue', 'boudoir', 'genoise', 'marron', 'arome', 'colorant', 'glucose', 'bicarbonate', 'cacahuete', 'arachide',
	]],
	['boissons', [
		'eau', 'vin', 'biere', 'cidre', 'jus', 'soda', 'cafe', 'the', 'rhum', 'cognac', 'calvados', 'whisky', 'vodka',
		'liqueur', 'porto', 'champagne', 'limonade', 'kirsch', 'armagnac', 'marsala', 'amaretto', 'grand marnier', 'pastis', 'sake',
	]],
	['surgeles', ['glace', 'glacon', 'sorbet']],
];

/** Mot → rayon ; les mots-clés passent par la même mise en forme que les noms */
const KEYWORD_AISLE = new Map<string, AisleId>();
for (const [aisle, words] of KEYWORDS) {
	for (const word of words) {
		const key = nameWords(word).join(' ');
		if (key && !KEYWORD_AISLE.has(key)) KEYWORD_AISLE.set(key, aisle);
	}
}

const PHRASE_AISLE: [string, AisleId][] = PHRASES.flatMap(([aisle, phrases]) =>
	phrases.map((phrase): [string, AisleId] => [` ${nameWords(phrase).join(' ')} `, aisle])
);

/** Herbe ou légume du rayon frais vendu sec ou moulu (« Ail en poudre », « Gingembre moulu ») : rayon épices */
const DRIED_WORDS = new Set(['moulu', 'moulue', 'poudre', 'seche', 'sechee', 'deshydrate', 'deshydratee']);

/** Rayon probable d'un ingrédient d'après son nom ; « autres » quand rien ne correspond */
export function guessAisle(name: string): AisleId {
	const words = nameWords(name);
	if (words.length === 0) return 'autres';
	const joined = ` ${words.join(' ')} `;
	for (const [phrase, aisle] of PHRASE_AISLE) {
		if (joined.includes(phrase)) return aisle;
	}
	for (let i = 0; i < words.length; i++) {
		// Mots-clés de deux mots d'abord (« filet mignon »), puis le mot seul
		const pair = i + 1 < words.length ? KEYWORD_AISLE.get(`${words[i]} ${words[i + 1]}`) : undefined;
		const aisle = pair ?? KEYWORD_AISLE.get(words[i]);
		if (aisle === 'fruits-legumes' && words.some((word) => DRIED_WORDS.has(word))) return 'epices';
		if (aisle) return aisle;
	}
	return 'autres';
}

/** Regroupe des éléments par rayon, dans l'ordre des rayons ; l'ordre des éléments est conservé */
export function groupByAisle<T>(items: T[], aisleOf: (item: T) => AisleId): { aisle: Aisle; items: T[] }[] {
	const byAisle = new Map<AisleId, T[]>();
	for (const item of items) {
		const id = aisleOf(item);
		const list = byAisle.get(id);
		if (list) list.push(item);
		else byAisle.set(id, [item]);
	}
	return AISLES.filter((aisle) => byAisle.has(aisle.id)).map((aisle) => ({ aisle, items: byAisle.get(aisle.id)! }));
}
