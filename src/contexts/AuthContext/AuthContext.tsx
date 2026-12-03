"use client";
import React, { createContext, useContext, useEffect, useState } from "react";
import { auth } from "@/lib/config/firebase-app";
import { loadFirestore } from "@/lib/config/firestore-lazy";
import { trackEvent } from "@/lib/analytics/track";
import { getErrorCode, getErrorMessage } from "@/lib/utils/error";
import {
	User,
	onAuthStateChanged,
	signOut,
	GoogleAuthProvider,
	signInWithPopup,
	createUserWithEmailAndPassword,
	signInWithEmailAndPassword,
	updateProfile
} from "firebase/auth";

// Flag pour désactiver temporairement la vérification email
// Mettre à true pour réactiver la vérification email
const REQUIRE_EMAIL_VERIFICATION = false;

interface AuthContextType {
	user: User | null;
	role: string | null;
	displayName?: string | null;
	logout: () => Promise<void>;
	signInWithGoogle: () => Promise<void>;
	signInWithEmail: (email: string, password: string) => Promise<void>;
	signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
	refreshUserData: () => Promise<void>;
	loading: boolean;
	error: string | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
	const [user, setUser] = useState<User | null>(null);
	const [role, setRole] = useState<string | null>(null);
	const [displayName, setDisplayName] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const fetchUserRole = async (userId: string) => {
	const { db, doc, getDoc } = await loadFirestore();
	const userRef = doc(db, "users", userId);
	const userDoc = await getDoc(userRef);
	if (userDoc.exists()) {
	  return userDoc.data().role;
	}
	return null;
	};

	const fetchUserDisplayName = async (userId: string, googleDisplayName: string | null) => {
	try {
	  const { db, doc, getDoc } = await loadFirestore();
	  const userRef = doc(db, "users", userId);
	  const userDoc = await getDoc(userRef);

	  // D'abord vérifier Firestore
	  if (userDoc.exists() && userDoc.data().displayName) {
		return userDoc.data().displayName;
	  }

	  // Sinon utiliser le displayName de Google
	  return googleDisplayName || null;
	} catch (err) {
	  console.error("Error fetching display name:", err);
	  return googleDisplayName || null;
	}
	};

	const createUserInFirestore = async (userId: string, email: string, displayName: string, emailVerified: boolean = false) => {
	const { db, doc, setDoc } = await loadFirestore();
	const userRef = doc(db, "users", userId);
	// À l'inscription, ce profil est écrit deux fois en parallèle (onAuthStateChanged, puis signUpWithEmail
	// ou signInWithGoogle). Fusion + champs vides omis : l'écriture arrivée en dernier ne peut pas
	// effacer le pseudo ou l'état de vérification posés par l'autre.
	await setDoc(userRef, {
	  email: email,
	  role: "user",
	  createdAt: new Date(),
	  ...(displayName.trim() && { displayName: displayName.trim() }),
	  ...(emailVerified && { emailVerified: true, emailVerifiedAt: new Date() })
	}, { merge: true });
	};

	const refreshUserData = async () => {
	if (!user) return;
	try {
	  const { db, doc, getDoc } = await loadFirestore();
	  const userRef = doc(db, "users", user.uid);
	  const userDoc = await getDoc(userRef);

	  if (userDoc.exists()) {
		const userData = userDoc.data();
		setRole(userData.role || null);
	  }

	  // Récupérer le displayName : d'abord Firestore, puis Google
	  const displayNameFromFirestore = await fetchUserDisplayName(user.uid, user.displayName);
	  setDisplayName(displayNameFromFirestore);
	} catch (err) {
	  console.error("Error refreshing user data:", err);
	  setError(err instanceof Error ? getErrorMessage(err) : "Error refreshing user data");
	}
	};

	useEffect(() => {
	const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
	  try {
		if (currentUser) {
		  // Set user even if email is not verified (we'll handle protection in routes)
		  setUser(currentUser);

		  const userRole = await fetchUserRole(currentUser.uid);

		  if (!userRole) {
			await createUserInFirestore(currentUser.uid, currentUser.email || "", currentUser.displayName || "");
			setRole("user");
		  } else {
			setRole(userRole);
		  }

		  // Récupérer le displayName : d'abord Firestore, puis Google
		  const displayNameFromFirestore = await fetchUserDisplayName(currentUser.uid, currentUser.displayName);
		  setDisplayName(displayNameFromFirestore);
		} else {
		  setUser(null);
		  setRole(null);
		  setDisplayName(null);
		}
	  } catch (err) {
		console.error("Error in auth state change:", err);
		setError(err instanceof Error ? getErrorMessage(err) : "An error occurred");
	  } finally {
		setLoading(false);
	  }
	});

	return () => unsubscribe();
	}, []);

	const logout = async () => {
		try {
			setError(null);
			await signOut(auth);
			setRole(null);
			// Le carnet est privé : ses données gardées sur l'appareil (hors ligne) sont effacées
			try {
				const { db, terminate, clearIndexedDbPersistence } = await loadFirestore();
				await terminate(db);
				await clearIndexedDbPersistence(db);
			} catch (cacheError) {
				console.error("Cache hors ligne non effacé :", cacheError);
			}
			// Rechargement complet : Firestore repart d'une instance neuve
			window.location.href = "/";
		} catch (err) {
			console.error("Error signing out:", err);
			setError(err instanceof Error ? getErrorMessage(err) : "Error signing out");
		}
	};

	const signInWithGoogle = async () => {
	try {
	  setError(null);
	  const provider = new GoogleAuthProvider();
	  const result = await signInWithPopup(auth, provider);

	  if (result.user) {
		const userRole = await fetchUserRole(result.user.uid);
		if (!userRole) {
		  // Les utilisateurs Google ont leur email vérifié automatiquement
		  await createUserInFirestore(result.user.uid, result.user.email || "", result.user.displayName || "", true);
		  setRole("user");
		  trackEvent("signup");
		}
	  }
	} catch (err) {
	  console.error("Error signing in with Google:", err);
	  setError(err instanceof Error ? getErrorMessage(err) : "Error signing in with Google");
	  throw err;
	}
	};

	const signInWithEmail = async (email: string, password: string) => {
	try {
	  setError(null);
	  const result = await signInWithEmailAndPassword(auth, email, password);

	  // Check if email is verified (seulement si la vérification est activée)
	  if (REQUIRE_EMAIL_VERIFICATION && !result.user.emailVerified) {
		await signOut(auth);
		throw new Error("Veuillez vérifier votre email avant de vous connecter. Un email de vérification vous a été envoyé.");
	  }
	  const userRole = await fetchUserRole(result.user.uid);
	  if (userRole) {
		setRole(userRole);
	  }

	} catch (err) {
	  console.error("Error signing in with email:", err);
	  setError(getErrorMessage(err) || "Error signing in with email");
	  throw err;
	}
	};

	const signUpWithEmail = async (email: string, password: string, displayName: string) => {
	try {
	  setError(null);

	  // Create user account
	  const result = await createUserWithEmailAndPassword(auth, email, password);
	  trackEvent("signup");

	  // Update profile with display name
	  await updateProfile(result.user, {
		displayName: displayName
	  });

	  // Send verification email via API route Next.js (seulement si la vérification est activée)
	  if (REQUIRE_EMAIL_VERIFICATION) {
		try {
		  const idToken = await result.user.getIdToken();
		  const response = await fetch('/api/send-verification-email', {
			method: 'POST',
			headers: {
			  'Content-Type': 'application/json',
			  Authorization: `Bearer ${idToken}`,
			},
			body: JSON.stringify({
			  displayName: displayName,
			}),
		  });

		  const responseData = await response.json();

		  if (!response.ok) {
			console.error("❌ Erreur API route:", responseData);
			throw new Error(responseData.error || responseData.message || 'Erreur lors de l\'envoi de l\'email');
		  }

		} catch (emailError) {
		  console.error("❌ Erreur lors de l'envoi de l'email de vérification:", emailError);

		  // Si l'envoi d'email échoue, on continue quand même pour créer l'utilisateur
		  // L'utilisateur pourra demander un renvoi d'email plus tard
		  if (getErrorMessage(emailError).includes('Trop de demandes') || getErrorMessage(emailError).includes('too-many-requests')) {
			throw new Error('Trop de demandes. Veuillez réessayer dans quelques minutes.');
		  }
		  throw new Error(getErrorMessage(emailError) || 'Erreur lors de l\'envoi de l\'email de vérification. Veuillez réessayer.');
		}
	  }

	  // Create user in Firestore
	  // Si la vérification est désactivée, considérer l'email comme vérifié
	  await createUserInFirestore(result.user.uid, email, displayName, !REQUIRE_EMAIL_VERIFICATION);

	  // L'utilisateur reste connecté ; l'accès aux pages protégées dépend de la vérification de l'email
	} catch (err) {
	  console.error("❌ Error signing up with email:", err);
	  console.error("Error code:", getErrorCode(err));
	  console.error("Error message:", getErrorMessage(err));
	  setError(getErrorMessage(err) || "Error signing up with email");
	  throw err;
	}
	};

	return (
	<AuthContext.Provider value={{
	  user,
	  role,
	  displayName,
	  logout,
	  signInWithGoogle,
	  signInWithEmail,
	  signUpWithEmail,
	  refreshUserData,
	  loading,
	  error
	}}>
	  {children}
	</AuthContext.Provider>
	);
};

export const useAuth = () => {
	const context = useContext(AuthContext);
	if (!context) {
		throw new Error("useAuth must be used within an AuthProvider");
	}
	return context;
};
