/**
 * Recopie l'ancienne liste « À faire » (champ users/{uid}.recipesToDo) dans la collection
 * par défaut users/{uid}/collections/a-faire, puis retire le champ.
 * Sans risque à relancer : les recettes déjà présentes dans la collection sont conservées.
 * À lancer juste après la mise en production du code qui lit la collection.
 *
 *   npm run migrate:a-faire -- --dry-run   (affiche ce qui serait fait, sans rien écrire)
 *   npm run migrate:a-faire
 *
 * Identifiants : variable FIREBASE_SERVICE_ACCOUNT_KEY (JSON) ou src/firebase/serviceAccountKey.json.
 */
import fs from 'fs';
import path from 'path';
import { cert, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

/** Mêmes valeurs que src/types/collection.types.ts (et les règles Firestore) */
const TODO_COLLECTION_ID = 'a-faire';
const TODO_COLLECTION_NAME = 'À faire';
const COLLECTION_MAX_RECIPES = 50;

const dryRun = process.argv.includes('--dry-run');

function loadServiceAccount() {
	if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
		return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
	}
	const file = path.join(process.cwd(), 'src', 'firebase', 'serviceAccountKey.json');
	if (fs.existsSync(file)) {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	}
	throw new Error('Aucun identifiant Firebase Admin (FIREBASE_SERVICE_ACCOUNT_KEY ou src/firebase/serviceAccountKey.json)');
}

function toMillis(value) {
	if (value && typeof value.toMillis === 'function') return value.toMillis();
	const parsed = value ? new Date(value).getTime() : NaN;
	return Number.isNaN(parsed) ? 0 : parsed;
}

const serviceAccount = loadServiceAccount();
initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id });
const db = getFirestore();

const users = await db.collection('users').get();
let migrated = 0;
let recipes = 0;

for (const userDoc of users.docs) {
	const old = userDoc.data().recipesToDo;
	if (!Array.isArray(old)) continue;

	// Ordre d'ajout, du plus ancien au plus récent (comme une collection)
	const oldIds = old
		.filter((item) => item && typeof item.recipeId === 'string' && item.recipeId)
		.sort((a, b) => toMillis(a.addedAt) - toMillis(b.addedAt))
		.map((item) => item.recipeId);

	const ref = userDoc.ref.collection('collections').doc(TODO_COLLECTION_ID);
	const existing = await ref.get();
	const currentIds = existing.exists && Array.isArray(existing.data().recipeIds) ? existing.data().recipeIds : [];
	const recipeIds = [...new Set([...oldIds, ...currentIds])].slice(0, COLLECTION_MAX_RECIPES);

	console.log(`${userDoc.id} : ${oldIds.length} recette(s) à faire${existing.exists ? `, ${currentIds.length} déjà dans la collection` : ''}`);
	migrated++;
	recipes += oldIds.length;
	if (dryRun) continue;

	const batch = db.batch();
	if (oldIds.length > 0) {
		batch.set(ref, {
			name: TODO_COLLECTION_NAME,
			recipeIds,
			createdAt: existing.exists ? existing.data().createdAt : FieldValue.serverTimestamp(),
			updatedAt: FieldValue.serverTimestamp(),
		});
	}
	batch.update(userDoc.ref, { recipesToDo: FieldValue.delete() });
	await batch.commit();
}

console.log(`${dryRun ? '🔎 (simulation) ' : '✅ '}${migrated} utilisateur(s), ${recipes} recette(s) « à faire » ${dryRun ? 'à recopier' : 'recopiées'}.`);
