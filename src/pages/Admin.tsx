import { useCallback, useEffect, useState } from "react";
import { Check, Coins, SlidersHorizontal } from "lucide-react";
import { useAuth } from "../auth";
import { SiteHeader } from "../components/site-header";
import { Button } from "../components/ui/button";

type Stats = { totalUsers?: number; todaySpends?: number; todayActiveUsers?: number };
type AdminUser = {
	id: string;
	name: string | null;
	email: string | null;
	verified: boolean;
	hasPassword: boolean;
	provider: string;
	todayDraws: number;
	balance: number;
};
type LedgerRow = {
	id: number;
	amount: number;
	reason: string;
	description: string | null;
	created_at?: string;
	user?: { name: string | null; email: string | null } | null;
};

type TabKey = "overview" | "users" | "ledger" | "settings";
const TABS: { key: TabKey; label: string }[] = [
	{ key: "overview", label: "概览" },
	{ key: "users", label: "用户" },
	{ key: "ledger", label: "积分流水" },
	{ key: "settings", label: "设置" },
];
const LEDGER_PAGE_SIZE = 30;

const reasonLabels: Record<string, string> = {
	register_bonus: "注册奖励",
	daily_login: "每日登录",
	draw_spend: "AI 作图",
	admin_adjust: "管理员调整",
};

export function AdminPage() {
	const { me, loading } = useAuth();
	const isAdmin = me?.role === "admin";

	const [tab, setTab] = useState<TabKey>("overview");
	const [stats, setStats] = useState<Stats>({});
	const [users, setUsers] = useState<AdminUser[]>([]);
	const [ledger, setLedger] = useState<LedgerRow[]>([]);
	const [ledgerPage, setLedgerPage] = useState(1);
	const [ledgerTotal, setLedgerTotal] = useState(0);
	const [config, setConfig] = useState<{ register_bonus: number; daily_login: number }>({
		register_bonus: 100,
		daily_login: 10,
	});

	const loadCore = useCallback(async () => {
		for (const action of ["stats", "users", "config"]) {
			const res = await fetch(`/api/admin?action=${action}`, { credentials: "include" });
			if (!res.ok) continue;
			const data = await res.json();
			if (action === "stats") setStats(data.stats ?? {});
			if (action === "users") setUsers(data.users ?? []);
			if (action === "config") setConfig(data.config ?? { register_bonus: 100, daily_login: 10 });
		}
	}, []);

	const loadLedger = useCallback(async (page: number) => {
		const res = await fetch(`/api/admin?action=ledger&page=${page}`, { credentials: "include" });
		if (!res.ok) return;
		const data = await res.json();
		setLedger(data.ledger ?? []);
		setLedgerTotal(Number(data.total ?? 0));
	}, []);

	useEffect(() => {
		if (isAdmin) void loadCore();
	}, [isAdmin, loadCore]);

	useEffect(() => {
		if (isAdmin && tab === "ledger") void loadLedger(ledgerPage);
	}, [isAdmin, tab, ledgerPage, loadLedger]);

	if (loading) {
		return <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">加载中…</div>;
	}
	if (!me) {
		return <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">请先从首页登录</div>;
	}
	if (!isAdmin) {
		return (
			<div className="flex min-h-screen flex-col bg-background">
				<SiteHeader />
				<main className="flex flex-1 items-center justify-center text-muted-foreground">
					403 — 此页面仅管理员可见
				</main>
			</div>
		);
	}

	const totalPages = Math.max(1, Math.ceil(ledgerTotal / LEDGER_PAGE_SIZE));

	return (
		<div className="flex min-h-screen flex-col bg-background">
			<SiteHeader />
			<main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
				<div className="flex flex-wrap items-end justify-between gap-3">
					<div>
						<h1 className="text-2xl font-bold tracking-tight">管理后台</h1>
						<p className="mt-1 text-sm text-muted-foreground">
							数据实时来自 EdgeOne Makers PostgreSQL · 按 UTC 日期统计
						</p>
					</div>
					<nav className="flex gap-1 rounded-lg border border-border/60 bg-card p-1">
						{TABS.map((t) => (
							<button
								key={t.key}
								type="button"
								onClick={() => {
									setTab(t.key);
									if (t.key === "ledger") void loadLedger(ledgerPage);
								}}
								className={`rounded-md px-4 py-1.5 text-sm transition-colors ${
									tab === t.key
										? "bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 font-medium text-white"
										: "text-muted-foreground hover:bg-muted hover:text-foreground"
								}`}
							>
								{t.label}
							</button>
						))}
					</nav>
				</div>

				{tab === "overview" && (
					<div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
						{[
							["注册用户", stats.totalUsers ?? 0],
							["今日作图次数", stats.todaySpends ?? 0],
							["今日活跃用户", stats.todayActiveUsers ?? 0],
						].map(([label, value]) => (
							<div key={String(label)} className="rounded-xl border border-border/60 bg-card p-5 text-center">
								<div className="text-3xl font-bold">{value}</div>
								<div className="mt-1 text-sm text-muted-foreground">{label}</div>
							</div>
						))}
					</div>
				)}

				{tab === "users" && (
					<div className="mt-8 overflow-x-auto rounded-xl border border-border/60 bg-card">
						<table className="w-full min-w-[720px] text-left text-sm">
							<thead className="border-b border-border/60 text-xs text-muted-foreground">
								<tr>
									<th className="px-4 py-2.5">用户</th>
									<th className="px-4 py-2.5">邮箱</th>
									<th className="px-4 py-2.5">登录方式</th>
									<th className="px-4 py-2.5">已验证</th>
									<th className="px-4 py-2.5">余额</th>
									<th className="px-4 py-2.5">今日作图</th>
								</tr>
							</thead>
							<tbody>
								{users.map((u) => (
									<tr key={u.id} className="border-b border-border/40 last:border-0">
										<td className="px-4 py-2.5">{u.name ?? "—"}</td>
										<td className="px-4 py-2.5 text-muted-foreground">{u.email ?? "—"}</td>
										<td className="px-4 py-2.5">
											<span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{u.provider || (u.hasPassword ? "email" : "—")}</span>
										</td>
										<td className="px-4 py-2.5">{u.verified ? "✓" : "—"}</td>
										<td className="px-4 py-2.5 font-bold tabular-nums">{u.balance}</td>
										<td className="px-4 py-2.5">{u.todayDraws}</td>
									</tr>
								))}
								{users.length === 0 && (
									<tr>
										<td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">暂无用户</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
				)}

				{tab === "ledger" && (
					<div className="mt-8 overflow-x-auto rounded-xl border border-border/60 bg-card">
						<div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
							<span className="text-sm font-semibold">积分流水</span>
							<span className="text-xs text-muted-foreground">
								共 {ledgerTotal} 条 · 第 {ledgerPage}/{totalPages} 页
							</span>
						</div>
						<table className="w-full min-w-[640px] text-left text-sm">
							<thead className="border-b border-border/60 text-xs text-muted-foreground">
								<tr>
									<th className="px-4 py-2.5">用户</th>
									<th className="px-4 py-2.5">类型</th>
									<th className="px-4 py-2.5">备注</th>
									<th className="px-4 py-2.5">变动</th>
									<th className="px-4 py-2.5">时间</th>
								</tr>
							</thead>
							<tbody>
								{ledger.map((r) => (
									<tr key={r.id} className="border-b border-border/40 last:border-0">
										<td className="px-4 py-2.5">
											{r.user?.name ?? "—"}
											<span className="ml-1 text-xs text-muted-foreground">{r.user?.email ?? ""}</span>
										</td>
										<td className="px-4 py-2.5">
											<span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
												{reasonLabels[r.reason] ?? r.reason}
											</span>
										</td>
										<td className="px-4 py-2.5 text-muted-foreground">{r.description ?? "—"}</td>
										<td
											className={`px-4 py-2.5 font-bold tabular-nums ${
												r.amount >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
											}`}
										>
											{r.amount >= 0 ? "+" : ""}
											{r.amount}
										</td>
										<td className="px-4 py-2.5 text-xs text-muted-foreground">
											{new Date(r.created_at ?? Date.now()).toLocaleString()}
										</td>
									</tr>
								))}
								{ledger.length === 0 && (
									<tr>
										<td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">暂无积分流水</td>
									</tr>
								)}
							</tbody>
						</table>
						<div className="flex items-center justify-end gap-3 border-t border-border/60 px-4 py-3 text-sm">
							<button
								type="button"
								disabled={ledgerPage <= 1}
								onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
								className="rounded-md border border-border/60 px-3 py-1 text-xs disabled:opacity-40"
							>
								上一页
							</button>
							<span className="text-xs text-muted-foreground">{ledgerPage} / {totalPages}</span>
							<button
								type="button"
								disabled={ledgerPage >= totalPages}
								onClick={() => setLedgerPage((p) => Math.min(totalPages, p + 1))}
								className="rounded-md border border-border/60 px-3 py-1 text-xs disabled:opacity-40"
							>
								下一页
							</button>
						</div>
					</div>
				)}

				{tab === "settings" && (
					<div className="mt-8 space-y-6">
						<ConfigCard initial={config} onSaved={() => void loadCore()} />
						<AdjustCard onSaved={() => void loadCore()} />
					</div>
				)}
			</main>
		</div>
	);
}

function ConfigCard({
	initial,
	onSaved,
}: {
	initial: { register_bonus: number; daily_login: number };
	onSaved: () => void;
}) {
	const [reg, setReg] = useState(initial.register_bonus);
	const [daily, setDaily] = useState(initial.daily_login);
	const [pending, setPending] = useState(false);
	const [msg, setMsg] = useState<{ ok?: boolean; text?: string }>({});

	async function submit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setPending(true);
		setMsg({});
		const res = await fetch("/api/admin?action=set-config", {
			method: "POST",
			credentials: "include",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ register_bonus: reg, daily_login: daily }),
		});
		const data = await res.json().catch(() => ({}));
		setPending(false);
		if (!res.ok) {
			setMsg({ text: data.error ?? "保存失败" });
			return;
		}
		setMsg({ ok: true, text: "规则已保存(立即生效)" });
		onSaved();
	}

	return (
		<form
			onSubmit={submit}
			className="rounded-xl border border-border/60 bg-card p-6"
		>
			<div className="flex items-center gap-2">
				<SlidersHorizontal className="h-4 w-4 text-violet-500" />
				<h2 className="font-semibold">积分规则</h2>
			</div>
			<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
				<label className="block">
					<span className="text-xs text-muted-foreground">注册奖励积分</span>
					<input
						name="register_bonus"
						type="number"
						min={0}
						className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
						value={reg}
						onChange={(e) => setReg(Number(e.target.value))}
					/>
				</label>
				<label className="block">
					<span className="text-xs text-muted-foreground">每日登录奖励积分</span>
					<input
						name="daily_login"
						type="number"
						min={0}
						className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
						value={daily}
						onChange={(e) => setDaily(Number(e.target.value))}
					/>
				</label>
			</div>
			<div className="mt-4 flex items-center gap-3">
				<Button
					type="submit"
					className="bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 text-white hover:opacity-90"
					disabled={pending}
				>
					保存规则
				</Button>
				{msg.text && (
					<span className={`flex items-center gap-1 text-xs ${msg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
						{msg.ok && <Check className="h-3.5 w-3.5" />}
						{msg.text}
					</span>
				)}
			</div>
		</form>
	);
}

function AdjustCard({ onSaved }: { onSaved: () => void }) {
	const [pending, setPending] = useState(false);
	const [msg, setMsg] = useState<{ ok?: boolean; text?: string }>({});

	async function submit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setPending(true);
		setMsg({});
		const form = e.currentTarget;
		const fd = new FormData(form);
		const res = await fetch("/api/admin?action=adjust", {
			method: "POST",
			credentials: "include",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				email: fd.get("email"),
				amount: Number(fd.get("amount")),
				description: fd.get("description"),
			}),
		});
		const data = await res.json().catch(() => ({}));
		setPending(false);
		if (!res.ok) {
			setMsg({ text: data.error ?? "调整失败" });
			return;
		}
		setMsg({ ok: true, text: "调整成功" });
		form.reset();
		onSaved();
	}

	return (
		<form onSubmit={submit} className="rounded-xl border border-border/60 bg-card p-6">
			<div className="flex items-center gap-2">
				<Coins className="h-4 w-4 text-violet-500" />
				<h2 className="font-semibold">手工调整用户积分</h2>
			</div>
			<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
				<input
					name="email"
					placeholder="用户邮箱"
					className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
				/>
				<input
					name="amount"
					type="number"
					placeholder="±积分(如 50 或 -20)"
					className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
				/>
				<input
					name="description"
					placeholder="备注(可选)"
					className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
				/>
			</div>
			<div className="mt-4 flex items-center gap-3">
				<Button type="submit" variant="outline" disabled={pending}>
					执行调整
				</Button>
				{msg.text && (
					<span className={`flex items-center gap-1 text-xs ${msg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
						{msg.ok && <Check className="h-3.5 w-3.5" />}
						{msg.text}
					</span>
				)}
			</div>
		</form>
	);
}
