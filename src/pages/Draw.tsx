import { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { SiteHeader } from "../components/site-header";
import { LoginCard } from "../components/login-card";
import { DrawWorkspace } from "./DrawWorkspace";

function hashQuery(): Record<string, string> {
	const q = window.location.hash.split("?")[1] ?? "";
	const out: Record<string, string> = {};
	for (const [k, v] of new URLSearchParams(q)) out[k] = v;
	return out;
}

export function DrawPage() {
	const { me, loading, refresh } = useAuth();
	const [query, setQuery] = useState<Record<string, string>>({});
	const [cfg, setCfg] = useState<{
		turnstileSiteKey?: string;
		githubEnabled: boolean;
		googleEnabled: boolean;
	}>({
		turnstileSiteKey: undefined,
		githubEnabled: false,
		googleEnabled: false,
	});

	useEffect(() => {
		setQuery(hashQuery());
		fetch("/api/config")
			.then((r) => r.json())
			.then((c) =>
				setCfg({
					turnstileSiteKey: c.turnstileSiteKey ?? undefined,
					githubEnabled: Boolean(c.githubEnabled),
					googleEnabled: Boolean(c.googleEnabled),
				}),
			)
			.catch(() => {});
	}, []);

	if (loading) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
				加载中…
			</div>
		);
	}

	if (!me) {
						return (
			<div className="flex min-h-screen flex-col bg-background">
				<SiteHeader />
				<main className="flex flex-1 items-center justify-center px-4 py-10">
					<LoginCard
						githubEnabled={cfg.githubEnabled}
						googleEnabled={cfg.googleEnabled}
						turnstileSiteKey={cfg.turnstileSiteKey}
					/>
				</main>
			</div>
		);
	}

	return (
		<div className="flex h-screen flex-col overflow-hidden bg-background">
			<SiteHeader />
			<DrawWorkspace
				userId={me.id}
				userName={me.name ?? me.email}
				pointsBalance={me.points}
				initialDrawingId={query.drawing}
				onSpent={() => void refresh()}
			/>
		</div>
	);
}
