"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Dialog } from 'primereact/dialog';
import { Checkbox } from 'primereact/checkbox';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { useToast } from '@/contexts/ToastContext/ToastContext';
import {
	cleanCollectionName,
	createCollection,
	getUserCollections,
	setRecipeInCollection
} from '@/lib/services/collections.service';
import { COLLECTION_MAX_RECIPES, COLLECTION_NAME_MAX, type RecipeCollection } from '@/types/collection.types';
import './CollectionPicker.css';

interface CollectionPickerProps {
	userId: string;
	recipeId: string;
	onClose: () => void;
}

/** Fenêtre « Ajouter à une collection » de la fiche recette : chargée seulement à l'ouverture. */
export default function CollectionPicker({ userId, recipeId, onClose }: CollectionPickerProps) {
	const { showToast } = useToast();
	const [collections, setCollections] = useState<RecipeCollection[] | null>(null);
	const [pendingId, setPendingId] = useState<string | null>(null);
	const [newName, setNewName] = useState('');
	const [creating, setCreating] = useState(false);

	useEffect(() => {
		let cancelled = false;
		getUserCollections(userId)
			.then((list) => { if (!cancelled) setCollections(list); })
			.catch((error) => {
				console.error('Collections indisponibles :', error);
				if (!cancelled) setCollections([]);
				showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de charger vos collections' });
			});
		return () => { cancelled = true; };
	}, [userId, showToast]);

	const toggle = async (target: RecipeCollection) => {
		const inside = !target.recipeIds.includes(recipeId);
		if (inside && target.recipeIds.length >= COLLECTION_MAX_RECIPES) {
			showToast({
				severity: 'warn',
				summary: 'Collection pleine',
				detail: `Une collection contient au plus ${COLLECTION_MAX_RECIPES} recettes`
			});
			return;
		}
		setPendingId(target.id);
		try {
			await setRecipeInCollection(userId, target.id, recipeId, inside);
			setCollections((current) => current && current.map((c) => c.id !== target.id ? c : {
				...c,
				recipeIds: inside ? [...c.recipeIds, recipeId] : c.recipeIds.filter((id) => id !== recipeId)
			}));
		} catch (error) {
			console.error('Collection non modifiée :', error);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de modifier la collection' });
		} finally {
			setPendingId(null);
		}
	};

	const handleCreate = async (event: React.FormEvent) => {
		event.preventDefault();
		const name = cleanCollectionName(newName);
		if (!name) return;
		setCreating(true);
		try {
			const id = await createCollection(userId, name, [recipeId]);
			setCollections((current) => [
				{ id, name, recipeIds: [recipeId], createdAt: new Date(), updatedAt: new Date() },
				...(current || [])
			]);
			setNewName('');
			showToast({ severity: 'success', summary: 'Collection créée', detail: `Recette ajoutée à « ${name} »` });
		} catch (error) {
			console.error('Collection non créée :', error);
			showToast({ severity: 'error', summary: 'Erreur', detail: 'Impossible de créer la collection' });
		} finally {
			setCreating(false);
		}
	};

	return (
		<Dialog
			header="Ajouter à une collection"
			visible
			onHide={onClose}
			className="collection-picker"
			style={{ width: '28rem' }}
			breakpoints={{ '640px': '95vw' }}
			dismissableMask
		>
			{collections === null ? (
				<p className="collection-picker-status">
					<i className="pi pi-spin pi-spinner" aria-hidden="true"></i> Chargement…
				</p>
			) : collections.length === 0 ? (
				<p className="collection-picker-status">
					Créez votre première collection, par exemple pour préparer les repas de la semaine.
				</p>
			) : (
				<ul className="collection-picker-list">
					{collections.map((c) => {
						const inputId = `collection-${c.id}`;
						return (
							<li key={c.id}>
								<Checkbox
									inputId={inputId}
									checked={c.recipeIds.includes(recipeId)}
									onChange={() => toggle(c)}
									disabled={pendingId === c.id}
								/>
								<label htmlFor={inputId}>
									<span className="collection-picker-name">{c.name}</span>
									<span className="collection-picker-count">
										{c.recipeIds.length} recette{c.recipeIds.length > 1 ? 's' : ''}
									</span>
								</label>
							</li>
						);
					})}
				</ul>
			)}

			<form className="collection-picker-new" onSubmit={handleCreate}>
				<label htmlFor="collection-new-name">Nouvelle collection</label>
				<div className="collection-picker-new-row">
					<InputText
						id="collection-new-name"
						value={newName}
						onChange={(e) => setNewName(e.target.value)}
						placeholder="Ex. Semaine du 7 décembre"
						maxLength={COLLECTION_NAME_MAX}
					/>
					<Button
						type="submit"
						label="Créer"
						icon="pi pi-plus"
						loading={creating}
						disabled={!cleanCollectionName(newName)}
					/>
				</div>
			</form>

			<Link href="/account/collections" className="collection-picker-link">
				Voir mes collections <i className="pi pi-arrow-right" aria-hidden="true"></i>
			</Link>
		</Dialog>
	);
}
