"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { useAuth } from '@/contexts/AuthContext/AuthContext';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import RequireEmailVerification from '@/components/ui/RequireEmailVerification/RequireEmailVerification';
import { cleanCollectionName, createCollection, getUserCollections, isTodoCollection } from '@/lib/services/collections.service';
import { COLLECTION_NAME_MAX, type RecipeCollection } from '@/types/collection.types';
import './collections.css';

/** Collections personnelles : listes nommées de recettes (ex. les repas de la semaine). */
export default function CollectionsPage() {
	const { user } = useAuth();
	const { showToast } = useToast();
	const [collections, setCollections] = useState<RecipeCollection[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [newName, setNewName] = useState('');
	const [creating, setCreating] = useState(false);
	const uid = user?.uid;

	useEffect(() => {
		if (!uid) return;
		let cancelled = false;
		getUserCollections(uid)
			.then((list) => { if (!cancelled) setCollections(list); })
			.catch((err) => {
				console.error('Collections indisponibles :', err);
				if (!cancelled) setError('Erreur lors du chargement de vos collections');
			})
			.finally(() => { if (!cancelled) setLoading(false); });
		return () => { cancelled = true; };
	}, [uid]);

	const handleCreate = async (event: React.FormEvent) => {
		event.preventDefault();
		const name = cleanCollectionName(newName);
		if (!uid || !name) return;
		setCreating(true);
		try {
			const id = await createCollection(uid, name);
			setCollections((current) => [
				{ id, name, recipeIds: [], createdAt: new Date(), updatedAt: new Date() },
				...current
			]);
			setNewName('');
		} catch (err) {
			console.error('Collection non créée :', err);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de créer la collection' });
		} finally {
			setCreating(false);
		}
	};

	return (
		<RequireEmailVerification>
			<div className="collections-page">
				<div className="collections-header">
					<h2>Mes Collections</h2>
					<p>
						Regroupez les recettes que vous prévoyez de cuisiner, par exemple celles de la semaine,
						pour voir les ingrédients qu&apos;elles partagent et faire les courses en une fois.
					</p>
				</div>

				<form className="collections-new" onSubmit={handleCreate}>
					<InputText
						value={newName}
						onChange={(e) => setNewName(e.target.value)}
						placeholder="Nom de la nouvelle collection (ex. Semaine du 7 décembre)"
						aria-label="Nom de la nouvelle collection"
						maxLength={COLLECTION_NAME_MAX}
					/>
					<Button
						type="submit"
						label="Créer"
						icon="pi pi-plus"
						loading={creating}
						disabled={!cleanCollectionName(newName)}
					/>
				</form>

				{error && (
					<div className="error-message">
						<i className="pi pi-exclamation-triangle" aria-hidden="true"></i>
						<span>{error}</span>
					</div>
				)}

				{loading ? (
					<p className="collections-status">
						<i className="pi pi-spin pi-spinner" aria-hidden="true"></i> Chargement de vos collections…
					</p>
				) : error ? null : (
					<>
					<ul className="collections-list">
						{collections.map((c) => (
							<li key={c.id}>
								<Link href={`/account/collections/${c.id}`} className="collections-card">
									<i className={`pi ${isTodoCollection(c.id) ? 'pi-bookmark' : 'pi-folder'}`} aria-hidden="true"></i>
									<span className="collections-card-name">{c.name}</span>
									<span className="collections-card-count">
										{c.recipeIds.length} recette{c.recipeIds.length > 1 ? 's' : ''}
									</span>
								</Link>
							</li>
						))}
					</ul>
					{/* Seule « À faire », toujours présente : on explique comment en créer d'autres */}
					{collections.length === 1 && (
						<p className="collections-hint">
							Créez une collection ci-dessus, ou utilisez le bouton « Collection » sur la page d&apos;une recette.
							{' '}<Link href="/planifier-ma-semaine">Comment planifier sa semaine ?</Link>
						</p>
					)}
					</>
				)}
			</div>
		</RequireEmailVerification>
	);
}
