"use client";
import React from 'react';
import dynamic from 'next/dynamic';
import './VideoEmbed.css';

// Lecteur chargé dans le navigateur seulement : rendu côté serveur, il ne correspond pas au rendu
// du navigateur (erreur d'hydratation). Son code n'est téléchargé que sur les fiches avec vidéo.
// En attendant, un cadre de la même hauteur (360 px, hauteur par défaut du lecteur) évite un saut de page.
const ReactPlayer = dynamic(() => import('react-player'), {
	ssr: false,
	loading: () => <div className="video-embed-placeholder" aria-hidden="true" />,
});

interface VideoEmbedProps {
	url: string;
}

const VideoEmbed: React.FC<VideoEmbedProps> = ({ url }) => {
	if (!url) return null;

	// TikTok : on affiche un lien cliquable (l'embed natif TikTok ne marche pas toujours en React)
	if (/tiktok\.com/.test(url)) {
		return (
			<div className="video-embed-tiktok">
				<a href={url} target="_blank" rel="noopener noreferrer" className="video-embed-tiktok-link">
					Voir la vidéo sur TikTok
				</a>
			</div>
		);
	}

	// Pour YouTube, Instagram, Facebook, etc.
	return (
		<div className="video-embed-player">
			<ReactPlayer url={url} controls width="100%" />
		</div>
	);
};

export default VideoEmbed;
