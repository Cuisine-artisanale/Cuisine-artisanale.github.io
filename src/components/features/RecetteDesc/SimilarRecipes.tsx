import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { isOptimizableImage } from '@/lib/utils/image';
import { getRecipeUrl } from '@/lib/utils/recipe-url';
import type { SimilarRecipe } from '@/lib/server/recipes';

/** Section « Recettes similaires » en bas de la fiche recette */
const SimilarRecipes: React.FC<{ similarRecipes: SimilarRecipe[] }> = ({ similarRecipes }) => (
	<div className="recette-similar-section">
		<h2>Recettes similaires</h2>
		{similarRecipes.length === 0 ? (
			<p className="no-similar">Pas d'autres recettes similaires disponibles</p>
		) : (
			<div className="similar-recipes-grid">
				{similarRecipes.map((recipe) => (
					<Link
						key={recipe.id}
						href={getRecipeUrl(recipe)}
						className="similar-recipe-card"
					>
						{recipe.images && recipe.images.length > 0 && (
							<Image
								src={recipe.images[0]}
								alt={`${recipe.title} - Recette similaire`}
								className="similar-recipe-image"
								width={300}
								height={200}
								loading="lazy"
								sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
								unoptimized={!isOptimizableImage(recipe.images[0])}
							/>
						)}
						<div className="similar-recipe-content">
							<h3>{recipe.title}</h3>
							<p className="recipe-type">{recipe.type}</p>
							{recipe.cookingTime && (
								<p className="recipe-time">
									<i className="pi pi-clock"></i> {recipe.cookingTime} min
								</p>
							)}
						</div>
					</Link>
				))}
			</div>
		)}
	</div>
);

export default SimilarRecipes;
