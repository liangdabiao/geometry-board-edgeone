import {
	createContext,
	useContext,
	useEffect,
	useState,
	type ReactNode,
} from "react";

export type Me = {
	id: string;
	email: string;
	name: string | null;
	image: string | null;
	passwordHash?: boolean;
	role: "user" | "admin";
	points: number;
};

type AuthState = {
	me: Me | null;
	loading: boolean;
	refresh: () => Promise<void>;
	setPoints: (n: number) => void;
};

const AuthCtx = createContext<AuthState>({
	me: null,
	loading: true,
	refresh: async () => {},
	setPoints: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
	const [me, setMe] = useState<Me | null>(null);
	const [loading, setLoading] = useState(true);

	async function refresh() {
		try {
			const res = await fetch("/api/auth/me", { credentials: "include" });
			if (res.ok) {
				const data = await res.json();
				setMe(data.user ?? null);
			} else {
				setMe(null);
			}
		} catch {
			setMe(null);
		} finally {
			setLoading(false);
		}
	}

	useEffect(() => {
		void refresh();
	}, []);

	return (
		<AuthCtx.Provider
			value={{ me, loading, refresh, setPoints: () => refresh() }}
		>
			{children}
		</AuthCtx.Provider>
	);
}

export function useAuth() {
	return useContext(AuthCtx);
}
