import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useAuth } from "../auth";
import { SiteHeader } from "../components/site-header";

type DrawingItem = {
	id: string;
	title: string;
	thumb: string | null;
	updated_at?: string;
	updatedAt?: string;
};

export function DrawingsPage() {
	const { me, loading } = useAuth();
	const [items, setItems] = useState<DrawingItem[]>([]);
	const [loaded, setLoaded] = useState(false);
	const [renamingId, setRenamingId] = useState<string | null>(null);
	const [renameValue, setRenameValue] = useState("");
	const [pending, setPending] = useState(false);

	const load = useCallback(async () => {
		const res = await fetch("/api/drawings", { credentials: "include" });
		if (res.ok) {
			const data = await res.json();
			setItems(data.drawings ?? []);
		}
		setLoaded(true);
	}, []);

	useEffect(() => {
		if (me) void load();
		else if (!loading) setLoaded(true);
	}, [me, loading, load]);

	if (loading) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">加载中…</div>
		);
	}
	if (!me) {
		return (
			<div className="flex min-h-screen flex-col items-center justify-center bg-background text-muted-foreground">
				请先从首页登录
			</div>
		);
	}

	async function rename(id: string) {
		const title = renameValue.trim();
		setRenamingId(null);
		if (!title) return;
		setPending(true);
		await fetch(`/api/drawings?id=${encodeURIComponent(id)}`, {
			method: "PATCH",
			credentials: "include",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ title }),
		});
		setItems((prev) => prev.map((i) => (i.id === id ? { ...i, title } : i)));
		setPending(false);
	}

	async function remove(id: string) {
		if (!window.confirm("确定删除这幅作品?此操作不可恢复。")) return;
		setPending(true);
		await fetch(`/api/drawings?id=${encodeURIComponent(id)}`, {
			method: "DELETE",
			credentials: "include",
		});
		setItems((prev) => prev.filter((i) => i.id !== id));
		setPending(false);
	}

	return (
		<div className="flex min-h-screen flex-col bg-background">
			<SiteHeader />
			<main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
				<div className="flex items-center justify-between">
					<div>
						<h1 className="text-2xl font-bold tracking-tight">我的作品</h1>
						<p className="mt-1 text-sm text-muted-foreground">
							共 {items.length} 幅 · 画板中的内容会自动保存到这里
						</p>
					</div>
					<a
						href="#/draw"
						className="rounded-lg bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 px-4 py-2 text-sm font-medium text-white hover:opacity-90"
					>
						＋ 新建画板
					</a>
				</div>

				{loaded && items.length === 0 && (
					<div className="mt-10 rounded-xl border border-border/60 bg-card p-10 text-center text-muted-foreground">
						还没有作品。去画板画第一幅吧 — 内容会自动保存到这里。
						<div className="mt-4">
							<a
								href="#/draw"
								className="rounded-lg bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 px-4 py-2 text-sm font-medium text-white hover:opacity-90"
							>
								＋ 新建画板
							</a>
						</div>
					</div>
				)}

				<div className={`mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 ${pending ? "opacity-60" : ""}`}>
					{items.map((item) => (
						<div
							key={item.id}
							className="group overflow-hidden rounded-xl border border-border/60 bg-card transition-all hover:border-violet-500/40 hover:shadow-lg hover:shadow-violet-500/10"
						>
							<a href={`#/draw?drawing=${item.id}`} className="block">
								<div className="flex h-36 items-center justify-center border-b border-border/40 bg-white">
									{item.thumb ? (
										/* eslint-disable-next-line @next/next/no-img-element */
										<img src={item.thumb} alt={item.title} className="h-full w-full object-contain" />
									) : (
										<span className="text-3xl">📐</span>
									)}
								</div>
							</a>
							<div className="p-4">
								{renamingId === item.id ? (
									<form
										onSubmit={async (e) => {
											e.preventDefault();
											await rename(item.id);
										}}
									>
										<input
											className="h-8 w-full rounded-md border border-violet-500/60 bg-background px-2 text-sm outline-none"
											value={renameValue}
											onChange={(e) => setRenameValue(e.target.value)}
											onBlur={() => rename(item.id)}
											autoFocus
											maxLength={80}
										/>
									</form>
								) : (
									<div
										className="cursor-pointer truncate text-sm font-medium hover:text-violet-500"
										title="点击重命名"
										onClick={() => {
											setRenamingId(item.id);
											setRenameValue(item.title);
										}}
									>
										{item.title}
									</div>
								)}
								<div className="mt-2 flex items-center justify-between">
									<span className="text-[11px] text-muted-foreground">
										{new Date(item.updatedAt ?? item.updated_at ?? Date.now()).toLocaleString()}
									</span>
									<div className="flex items-center gap-1.5">
										<a
											href={`#/draw?drawing=${item.id}`}
											className="rounded-md border border-border/60 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:border-violet-500/40 hover:text-foreground"
										>
											打开
										</a>
										<button
											type="button"
											onClick={() => remove(item.id)}
											title="删除"
											className="rounded-md border border-border/60 p-1 text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
										>
											<Trash2 className="h-3.5 w-3.5" />
										</button>
									</div>
								</div>
							</div>
						</div>
					))}
				</div>
			</main>
		</div>
	);
}
