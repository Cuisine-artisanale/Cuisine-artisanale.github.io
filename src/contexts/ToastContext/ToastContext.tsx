import React, { createContext, useContext, useMemo, useRef } from 'react';
import { Toast } from 'primereact/toast';
import { showToast } from '@/lib/utils/toast';

type ToastOptions = {
	severity: 'success' | 'info' | 'warn' | 'error';
	summary: string;
	detail: string;
	life?: number;
};

interface ToastContextType {
	showToast: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
	const toast = useRef<Toast>(null);

	// Valeur stable : showToast peut figurer dans les dépendances d'un useEffect sans le relancer
	const value = useMemo<ToastContextType>(
		() => ({ showToast: (options: ToastOptions) => showToast(toast, options) }),
		[]
	);

	return (
		<ToastContext.Provider value={value}>
			{children}
			<Toast ref={toast} />
		</ToastContext.Provider>
	);
};

export const useToast = () => {
	const context = useContext(ToastContext);
	if (context === undefined) {
		throw new Error('useToast must be used within a ToastProvider');
	}
	return context;
};
