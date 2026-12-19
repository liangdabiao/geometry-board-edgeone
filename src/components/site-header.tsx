import { LogIn, LogOut, Settings, ShieldCheck, Sparkles, User } from "lucide-react";
import { useAuth } from "../auth";
import { ThemeToggle } from "../lib/theme";
import { Button } from "./ui/button";

// 顶部导航:未登录展示"登录";登录后展示 画板/作品库/设置/(管理员)后台 与退出。
export function SiteHeader() {
	const { me, refresh } = useAuth();
	const loggedIn = Boolean(me);

	async function logout() {
		await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
		await refresh();
		window.location.hash = "#/";
	}

	return (
		<header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/80 backdrop-blur">
			<div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
				<a href="#/" className="flex items-center gap-2 font-semibold">
					<span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-sm">
						<Sparkles className="h-4 w-4" />
					</span>
					<span className="tracking-tight">几何画板</span>
				</a>

				<nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
					<a href="#/#features" className="transition-colors hover:text-foreground">
						功能
					</a>
					<a href="#/draw" className="transition-colors hover:text-foreground">
						画板
					</a>
					{me && (
						<a href="#/drawings" className="transition-colors hover:text-foreground">
							作品库
						</a>
					)}
					{me && (
						<a href="#/settings" className="transition-colors hover:text-foreground">
							设置
						</a>
					)}
					{loggedIn && me?.role === "admin" && (
						<a href="#/admin" className="flex items-center gap-1 transition-colors hover:text-foreground">
							<ShieldCheck className="h-3.5 w-3.5" />
							管理后台
						</a>
					)}
				</nav>

				<div className="flex items-center gap-2">
					<ThemeToggle />
					{me ? (
						<>
							<a href="#/settings" className="flex items-center gap-1.5 rounded-md p-1.5 text-sm text-foreground/90 transition-colors hover:bg-accent" title="个人设置">
								<Settings className="h-4 w-4" />
								<span className="hidden max-w-[120px] truncate sm:inline">
									{me?.name ?? me?.email}
								</span>
							</a>
							<Button variant="ghost" size="sm" type="button" onClick={logout} title="退出登录">
								<LogOut className="h-4 w-4" />
							</Button>
						</>
					) : (
						<a href="#/draw" className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90">
							<LogIn className="mr-1 inline h-4 w-4" />
							登录
						</a>
					)}
				</div>
			</div>
		</header>
	);
}
