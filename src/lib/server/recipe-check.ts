/**
 * Relecture d'une recette par Claude (Anthropic) avant de la proposer à l'utilisateur :
 *  - import TikTok : Claude compare le brouillon au texte source (légende + texte collé) ;
 *  - formulaire manuel : Claude remet en forme la saisie (liste collée d'un bloc, étapes groupées…).
 * Il corrige les erreurs évidentes et signale ce qui reste à vérifier.
 *
 * Configuration : ANTHROPIC_API_KEY (sans clé, la relecture est simplement ignorée),
 * ANTHROPIC_MODEL facultatif (claude-haiku-5-5 par défaut).
 */
import Anthropic from '@anthropic-ai/sdk';
import type { ImportDraft } from '@/types/import.types';

const RECIPE_TYPES = ['Entrée', 'Plat', 'Dessert', 'Boisson'];

/** Valeurs brutes renvoyées par Claude, normalisées ensuite par l'appelant. */
export interface RecipeCheckResult {
	title: string;
	type: string;
	preparationTime: number;
	cookingTime: number;
	/** 0 si le nombre de personnes est inconnu */
	servings: number;
	ingredients: { name: string; quantity: string; unit: string }[];
	steps: string[];
	/** Corrections appliquées, en une phrase chacune */
	corrections: string[];
	/** Points que l'utilisateur doit vérifier lui-même */
	warnings: string[];
}

const SCHEMA = {
	type: 'object',
	properties: {
		title: { type: 'string' },
		type: { type: 'string', enum: RECIPE_TYPES },
		preparationTime: { type: 'integer' },
		cookingTime: { type: 'integer' },
		servings: { type: 'integer' },
		ingredients: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					name: { type: 'string' },
					quantity: { type: 'string' },
					unit: { type: 'string' },
				},
				required: ['name', 'quantity', 'unit'],
				additionalProperties: false,
			},
		},
		steps: { type: 'array', items: { type: 'string' } },
		corrections: { type: 'array', items: { type: 'string' } },
		warnings: { type: 'array', items: { type: 'string' } },
	},
	required: ['title', 'type', 'preparationTime', 'cookingTime', 'servings', 'ingredients', 'steps', 'corrections', 'warnings'],
	additionalProperties: false,
} as const;

const SYSTEM = `Tu relis des recettes de cuisine extraites automatiquement d'une vidéo TikTok, avant qu'un utilisateur ne les vérifie.
On te donne le texte source (légende de la vidéo, éventuellement complétée par l'utilisateur) et le brouillon extrait.

Renvoie le brouillon corrigé :
- Corrige uniquement les erreurs évidentes au regard du texte source : quantité ou unité mal lue, ingrédient oublié alors qu'il figure dans le texte ou dans les étapes, ingrédient en double, étape coupée ou en double, temps de préparation/cuisson incohérent avec les étapes, type de plat erroné, faute d'orthographe dans un nom d'ingrédient ou le titre.
- N'invente rien : si une information n'est pas dans le texte source, laisse la valeur du brouillon (0 ou vide si inconnue). Ne rajoute pas d'ingrédient « de bon sens » absent du texte.
- Garde le français, les unités françaises courtes (g, kg, ml, cl, l, c. à s., c. à c., pincée…) et la formulation de l'utilisateur quand elle est correcte.
- servings : nombre de personnes, 0 si inconnu. Temps en minutes.

Dans « corrections », décris chaque modification en une courte phrase (ex. « Quantité de farine corrigée : 250 g au lieu de 25 g »). Liste vide si rien n'a changé.
Dans « warnings », signale en une courte phrase uniquement une information utile à la recette qui manque ou se contredit dans le texte source et que l'utilisateur doit compléter : quantité absente pour un ingrédient qui en demande une, temps de cuisson absent alors que les étapes comportent une cuisson, étapes contradictoires. Ne signale pas les précisions de détail que le texte n'a pas besoin de donner (taille ou calibre des œufs, variété ou marque d'un produit, ingrédient compté sans unité comme « 4 œufs », « sel, poivre » sans quantité). Trois points au maximum ; liste vide dans le doute ou si rien d'important ne manque.`;

let client: Anthropic | null = null;

function getClient(): Anthropic | null {
	if (!process.env.ANTHROPIC_API_KEY) return null;
	// Relecture rapide : l'utilisateur attend la fin de l'analyse, inutile d'insister longtemps
	client ??= new Anthropic({ timeout: 25_000, maxRetries: 1 });
	return client;
}

/** Appel de Claude avec une réponse JSON imposée par `schema`. Les échecs sont journalisés (logs Vercel). */
async function askClaude<T>(system: string, content: string, schema: Record<string, unknown>): Promise<{ result: T | null; error: string | null }> {
	const anthropic = getClient();
	if (!anthropic) return { result: null, error: 'MISSING_ANTHROPIC_API_KEY' };

	let error: string;
	try {
		const response = await anthropic.messages.create({
			model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
			max_tokens: 8000,
			system,
			output_config: {
				effort: 'low',
				format: { type: 'json_schema', schema },
			},
			messages: [{ role: 'user', content }],
		});

		if (response.stop_reason === 'end_turn') {
			const text = response.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
			return { result: JSON.parse(text) as T, error: null };
		}
		error = `ANTHROPIC_STOP_${response.stop_reason}`;
	} catch (caught) {
		if (caught instanceof Anthropic.APIError) {
			error = `ANTHROPIC_HTTP_${caught.status}: ${caught.message.slice(0, 160)}`;
		} else {
			error = caught instanceof SyntaxError ? 'ANTHROPIC_INVALID_JSON' : 'ANTHROPIC_FETCH_FAILED';
		}
	}
	console.warn('Relecture de recette par Claude impossible :', error);
	return { result: null, error };
}

export async function checkImportedRecipe(
	draft: ImportDraft,
	sourceText: string,
): Promise<{ result: RecipeCheckResult | null; error: string | null }> {
	const extracted = {
		title: draft.title,
		type: draft.type,
		preparationTime: draft.preparationTime,
		cookingTime: draft.cookingTime,
		servings: draft.servings ?? 0,
		ingredients: draft.ingredients.map(({ name, quantity, unit }) => ({ name, quantity, unit })),
		steps: draft.steps,
	};

	return askClaude<RecipeCheckResult>(
		SYSTEM,
		`<texte_source>\n${sourceText.slice(0, 6000)}\n</texte_source>\n\n<brouillon>\n${JSON.stringify(extracted)}\n</brouillon>`,
		SCHEMA,
	);
}

// ---------------------------------------------------------------------------
// Recette saisie à la main (formulaire « Écrire la recette »)
// ---------------------------------------------------------------------------

export interface ManualRecipePart {
	title: string;
	ingredients: { name: string; quantity: string; unit: string }[];
	steps: string[];
}

export interface ManualRecipe {
	title: string;
	type: string;
	preparationTime: number;
	cookingTime: number;
	/** 0 si le nombre de personnes est inconnu */
	servings: number;
	parts: ManualRecipePart[];
}

export interface ManualRecipeCheckResult extends ManualRecipe {
	corrections: string[];
	warnings: string[];
}

const MANUAL_SCHEMA = {
	type: 'object',
	properties: {
		title: { type: 'string' },
		type: { type: 'string', enum: RECIPE_TYPES },
		preparationTime: { type: 'integer' },
		cookingTime: { type: 'integer' },
		servings: { type: 'integer' },
		parts: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					title: { type: 'string' },
					ingredients: SCHEMA.properties.ingredients,
					steps: { type: 'array', items: { type: 'string' } },
				},
				required: ['title', 'ingredients', 'steps'],
				additionalProperties: false,
			},
		},
		corrections: { type: 'array', items: { type: 'string' } },
		warnings: { type: 'array', items: { type: 'string' } },
	},
	required: ['title', 'type', 'preparationTime', 'cookingTime', 'servings', 'parts', 'corrections', 'warnings'],
	additionalProperties: false,
} as const;

const MANUAL_SYSTEM = `Tu relis une recette de cuisine qu'un utilisateur vient de saisir dans un formulaire, avant qu'elle soit envoyée en modération.
Les utilisateurs collent souvent leur recette d'un bloc : toute la liste d'ingrédients dans un seul champ « ingrédient », ou toutes les étapes dans une seule étape.

Renvoie la recette remise en forme :
- Un ingrédient par ligne : sépare une liste collée d'un bloc, et range pour chacun la quantité, l'unité (courte : g, kg, ml, cl, l, c. à s., c. à c., pincée…) et le nom (sans « de », « d' » au début : « 450 g de viande hachée » donne quantité 450, unité g, nom « Viande hachée »). Pas d'unité pour un ingrédient compté (« 2 œufs » : quantité 2, unité vide).
- Une action par étape : découpe un bloc de texte en étapes numérotées, sans numéro au début du texte. Ne réécris pas les phrases au-delà des fautes évidentes.
- Corrige les fautes d'orthographe évidentes et les valeurs incohérentes (type de plat).
- Temps de préparation et de cuisson en minutes : si un temps vaut 0 mais que les étapes donnent une durée (« cuire 10 min »), complète-le. Sinon garde la valeur saisie.
- N'invente rien : aucun ingrédient, quantité ou étape absents du texte saisi. Garde le même nombre de parties, dans le même ordre, avec leurs titres.
- servings : nombre de personnes, 0 si inconnu.

Dans « corrections », décris chaque modification en une courte phrase (ex. « Liste d'ingrédients séparée en 7 lignes »). Liste vide si la recette était déjà bien saisie.
Dans « warnings », signale en une courte phrase uniquement une information utile qui manque ou se contredit et que l'utilisateur doit compléter : quantité absente pour un ingrédient qui en demande une, ingrédient coupé en plein mot, temps de cuisson absent alors que les étapes comportent une cuisson. Ne signale jamais : le sel, le poivre, les épices ou herbes « au goût » sans quantité (c'est normal), le calibre des œufs, la marque d'un produit. Trois points au maximum ; liste vide dans le doute.`;

export async function checkManualRecipe(recipe: ManualRecipe): Promise<{ result: ManualRecipeCheckResult | null; error: string | null }> {
	return askClaude<ManualRecipeCheckResult>(MANUAL_SYSTEM, `<recette_saisie>\n${JSON.stringify(recipe).slice(0, 12000)}\n</recette_saisie>`, MANUAL_SCHEMA);
}
