"use client";
import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { isOptimizableImage } from '@/lib/utils/image';
import type { ImageCredit } from '@/types/recipe.types';

interface RecipeGalleryProps {
	images: string[];
	title: string;
	imageCredit?: ImageCredit;
}

/** Photos de la fiche recette : défilement toutes les 5 s, arrêté dès qu'on choisit une miniature */
const RecipeGallery: React.FC<RecipeGalleryProps> = ({ images, title, imageCredit }) => {
	const [currentImageIndex, setCurrentImageIndex] = useState(0);
	const intervalRef = useRef<NodeJS.Timeout | null>(null);

	useEffect(() => {
		if (images.length > 1) {
			intervalRef.current = setInterval(() => {
				setCurrentImageIndex((prevIndex) => (prevIndex === images.length - 1 ? 0 : prevIndex + 1));
			}, 5000);
		}
		return () => {
			if (intervalRef.current) clearInterval(intervalRef.current);
		};
	}, [images]);

	const handleImageClick = (index: number) => {
		setCurrentImageIndex(index);
		if (intervalRef.current) clearInterval(intervalRef.current);
	};

	return (
		<div className="recipe-hero-gallery">
			<div className="recipe-hero-image">
				<Image
					src={images[currentImageIndex]}
					alt={`${title} - photo ${currentImageIndex + 1}`}
					width={800}
					height={600}
					priority={currentImageIndex === 0}
					sizes="(max-width: 900px) 100vw, 50vw"
					unoptimized={!isOptimizableImage(images[currentImageIndex])}
				/>
			</div>
			{imageCredit && (
				<p className="recipe-hero-credit">
					Photo :{' '}
					<a href={imageCredit.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
						{imageCredit.author}
					</a>
					{imageCredit.license && (
						<>
							{' · '}
							{imageCredit.licenseUrl ? (
								<a href={imageCredit.licenseUrl} target="_blank" rel="noopener noreferrer nofollow">
									{imageCredit.license}
								</a>
							) : (
								imageCredit.license
							)}
						</>
					)}
				</p>
			)}
			{images.length > 1 && (
				<div className="recipe-hero-thumbnails">
					{images.map((image, index) => (
						<button
							type="button"
							key={index}
							className={`recipe-hero-thumbnail${index === currentImageIndex ? ' is-active' : ''}`}
							aria-label={`Afficher la photo ${index + 1}`}
							aria-pressed={index === currentImageIndex}
							onClick={() => handleImageClick(index)}
						>
							<Image
								src={image}
								alt=""
								width={100}
								height={100}
								sizes="72px"
								unoptimized={!isOptimizableImage(image)}
							/>
						</button>
					))}
				</div>
			)}
		</div>
	);
};

export default RecipeGallery;
