import { useEffect, useState } from "react";
import { Check, KeyRound, User } from "lucide-react";
import { useAuth } from "../auth";
import { SiteHeader } from "../components/site-header";
import { Button } from "../components/ui/button";
import { Coins } from "lucide-react";

type LedgerRow = {
	id: number;
	amount: number;
	reason: string;
	description: string | null;
	created_at?: string;
	createdAt?: string;
};

const reasonLabels: Record<string, string> = {
	register_bonus: "注册奖励",
	daily_login: "每日登录奖励",
	draw_spend: "AI 作图消耗",
	admin_adjust: "管理员调整",
};

export function SettingsPage() {
	const { me, loading, refresh } = useAuth();
	const [balance, setBalance] = useState(0);
	const [ledger, setLedger] = useState<LedgerRow[]>([]);
	const [showAll, setShowAll] = useState(false);

	useEffect(() => {
		if (!me) return;
		fetch("/api/points", { credentials: "include" })
			.then((r) => r.json())
			.then((d) => {
				setBalance(d.balance ?? 0);
				setLedger(d.ledger ?? []);
			})
			.catch(() => {});
	}, [me]);

	if (loading) {
		return <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">加载中…</div>;
	}
	if (!me) {
		return (
			<div className="flex min-h-screen flex-col items-center justify-center bg-background text-muted-foreground">
				请先从首页登录
			</div>
		);
	}

	const rows = showAll ? ledger : ledger.slice(0, 5);

	return (
		<div className="flex min-h-screen flex-col bg-background">
			<SiteHeader />
			<main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
				<h1 className="text-2xl font-bold tracking-tight">个人设置</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					邮箱:{me.email}(不可修改)
				</p>

				<div className="mt-8 space-y-6">
					<ProfileCard initialName={me.name ?? ""} initialImage={me.image ?? ""} onSaved={() => void refresh()} />
					<PasswordCard hasPassword={me.passwordHash === true} />
					<div className="rounded-xl border border-border/60 bg-card p-6">
						<div className="flex items-center justify-between">
							<div className="flex items-center gap-2">
								<Coins className="h-4 w-4 text-amber-500" />
								<h2 className="font-semibold">我的积分</h2>
							</div>
							<div className="text-2xl font-bold text-amber-500">{balance}</div>
						</div>
						{ledger.length === 0 ? (
							<p className="mt-4 text-sm text-muted-foreground">
								暂无积分记录。注册和每日登录都会自动获得积分。
							</p>
						) : (
							<div className="mt-4 space-y-1.5">
								{rows.map((r) => (
									<div
										key={r.id}
										className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs"
									>
										<div>
											<span className="font-medium">{reasonLabels[r.reason] ?? r.reason}</span>
											{r.description && (
												<span className="ml-2 text-muted-foreground">{r.description}</span>
											)}
										</div>
										<div className="flex items-center gap-3">
											<span className="text-muted-foreground">
												{new Date(r.created_at ?? r.createdAt ?? Date.now()).toLocaleDateString()}
											</span>
											<span
												className={`font-bold tabular-nums ${
													r.amount >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
												}`}
											>
												{r.amount >= 0 ? "+" : ""}
												{r.amount}
											</span>
										</div>
									</div>
								))}
								{ledger.length > 5 && (
									<button
										type="button"
										className="pt-1 text-xs text-violet-500 hover:underline"
										onClick={() => setShowAll((v) => !v)}
									>
										{showAll ? "收起" : `查看全部(${ledger.length} 条)`}
									</button>
								)}
							</div>
						)}
					</div>
				</div>
			</main>
		</div>
	);
}

function ProfileCard({
	initialName,
	initialImage,
	onSaved,
}: {
	initialName: string;
	initialImage: string;
	onSaved: () => void;
}) {
	const [name, setName] = useState(initialName);
	const [image, setImage] = useState(initialImage);
	const [pending, setPending] = useState(false);
	const [msg, setMsg] = useState<{ ok?: boolean; text?: string }>({});

	async function submit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setPending(true);
		setMsg({});
		const res = await fetch("/api/auth/profile", {
			method: "POST",
			credentials: "include",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name, image }),
		});
		const data = await res.json().catch(() => ({}));
		setPending(false);
		if (!res.ok) {
			setMsg({ text: data.error ?? "保存失败" });
			return;
		}
		setMsg({ ok: true, text: "资料已更新" });
		onSaved();
	}

	return (
		<form onSubmit={submit} className="rounded-xl border border-border/60 bg-card p-6">
			<div className="flex items-center gap-2">
				<User className="h-4 w-4 text-violet-500" />
				<h2 className="font-semibold">基本信息</h2>
			</div>
			<div className="mt-5 flex items-start gap-5">
				{image ? (
					/* eslint-disable-next-line @next/next/no-img-element */
					<img src={image} alt="头像" className="h-16 w-16 shrink-0 rounded-full border border-border/60 object-cover" />
				) : (
					<div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-xl text-white">
						{(name || "?").slice(0, 1).toUpperCase()}
					</div>
				)}
				<div className="flex-1 space-y-3">
					<label className="block">
						<span className="text-xs text-muted-foreground">昵称</span>
						<input
							name="name"
							className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
							value={name}
							onChange={(e) => setName(e.target.value)}
							maxLength={50}
						/>
					</label>
					<label className="block">
						<span className="text-xs text-muted-foreground">头像图片 URL(可选)</span>
						<input
							name="image"
							className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
							placeholder="https://…/avatar.png"
							value={image}
							onChange={(e) => setImage(e.target.value)}
						/>
					</label>
				</div>
			</div>
			<div className="mt-4 flex items-center gap-3">
				<Button
					type="submit"
					className="bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 text-white hover:opacity-90"
					disabled={pending}
				>
					保存资料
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

function PasswordCard({ hasPassword }: { hasPassword: boolean }) {
	const [pending, setPending] = useState(false);
	const [msg, setMsg] = useState<{ ok?: boolean; text?: string }>({});

	async function submit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setPending(true);
		setMsg({});
		const form = e.currentTarget;
		const fd = new FormData(form);
		const res = await fetch("/api/auth/password", {
			method: "POST",
			credentials: "include",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ current: fd.get("current"), next: fd.get("next") }),
		});
		const data = await res.json().catch(() => ({}));
		setPending(false);
		if (!res.ok) {
			setMsg({ text: data.error ?? "更新失败" });
			return;
		}
		setMsg({ ok: true, text: "密码已更新" });
		form.reset();
	}

	return (
		<form onSubmit={submit} className="rounded-xl border border-border/60 bg-card p-6">
			<div className="flex items-center gap-2">
				<KeyRound className="h-4 w-4 text-violet-500" />
				<h2 className="font-semibold">修改密码</h2>
			</div>
			<div className="mt-5 space-y-3">
				<label className="block">
					<span className="text-xs text-muted-foreground">当前密码(未设置过密码则留空)</span>
					<input
						name="current"
						type="password"
						className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
					/>
				</label>
				<label className="block">
					<span className="text-xs text-muted-foreground">新密码(至少 8 位)</span>
					<input
						name="next"
						type="password"
						className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-violet-500/60"
					/>
				</label>
			</div>
			<div className="mt-4 flex items-center gap-3">
				<Button type="submit" variant="outline" disabled={pending}>
					更新密码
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
