/**
 * Service d'email côté serveur (API routes Next.js)
 * Utilise Resend pour l'envoi d'emails depuis les API routes
 */

import { Resend } from "resend";
import { getErrorMessage } from "@/lib/utils/error";

const resend = process.env.RESEND_API_KEY
	? new Resend(process.env.RESEND_API_KEY)
	: null;

export interface EmailOptions {
	to: string | string[];
	/** Copie cachée : les destinataires de `to` ne voient pas ces adresses */
	bcc?: string | string[];
	subject: string;
	html: string;
	text?: string;
	from?: string;
}

export interface EmailResult {
	success: boolean;
	messageId?: string;
	error?: string;
}

/**
 * Envoie un email via Resend
 */
export async function sendEmail(options: EmailOptions): Promise<EmailResult> {
	if (!resend) {
		return {
			success: false,
			error: "RESEND_API_KEY n'est pas configurée",
		};
	}

	try {
		const { data, error } = await resend.emails.send({
			from: options.from || process.env.RESEND_FROM_EMAIL || "a.sabatier@cuisine-artisanale.fr",
			to: Array.isArray(options.to) ? options.to : [options.to],
			...(options.bcc ? { bcc: options.bcc } : {}),
			subject: options.subject,
			html: options.html,
			text: options.text,
		});

		if (error) {
			return {
				success: false,
				error: error.message || "Erreur Resend inconnue",
			};
		}

		return {
			success: true,
			messageId: data?.id,
		};
	} catch (error) {
		console.error("Erreur lors de l'envoi de l'email:", error);
		return {
			success: false,
			error: getErrorMessage(error) || "Erreur inconnue lors de l'envoi",
		};
	}
}

