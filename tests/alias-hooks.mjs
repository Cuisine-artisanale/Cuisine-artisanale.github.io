/**
 * Pour `npm test` : fait comprendre à Node les imports « @/… » du projet (src/…),
 * comme le font TypeScript et Next.js. Node 24 exécute les fichiers .ts directement.
 */
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (!specifier.startsWith('@/')) return nextResolve(specifier, context);
		const base = `${SRC}${specifier.slice(2)}`;
		const file = [base, `${base}.ts`, `${base}.tsx`].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
		if (!file) throw new Error(`Import introuvable : ${specifier}`);
		const resolved = nextResolve(pathToFileURL(file).href, context);
		return file.endsWith('.json') ? { ...resolved, importAttributes: { type: 'json' } } : resolved;
	},
});
