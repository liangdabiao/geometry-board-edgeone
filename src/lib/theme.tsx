// 防闪烁主题:内联脚本先行设置 + React 切换按钮
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const THEME_KEY = "__PREFERRED_THEME__";

// 首帧注入(等价于 CF 版的 ThemeScript)
export function ThemeScript() {
	const code = `(function(){
  var k="${THEME_KEY}";
  function set(t){
    document.documentElement.classList.remove("light","dark");
    document.documentElement.dataset.theme=t;
    document.documentElement.classList.add(t);
    try{localStorage.setItem(k,t);}catch(e){}
  }
  var saved=null;
  try{saved=localStorage.getItem(k);}catch(e){}
  var mq=window.matchMedia("(prefers-color-scheme: dark)");
  set(saved||(mq.matches?"dark":"light"));
  mq.addEventListener("change",function(e){ if(!localStorage.getItem(k)) set(e.matches?"dark":"light"); });
})();`;
	return <script dangerouslySetInnerHTML={{ __html: code }} />;
}

export function ThemeToggle() {
	const [theme, setTheme] = useState<"light" | "dark">("light");

	useEffect(() => {
		const el = document.documentElement;
		setTheme(
			el.classList.contains("dark")
				? "dark"
				: (localStorage.getItem(THEME_KEY) as "light" | "dark") || "light",
		);
	}, []);

	function toggle() {
		const next = theme === "dark" ? "light" : "dark";
		setTheme(next);
		localStorage.setItem(THEME_KEY, next);
		const el = document.documentElement;
		el.classList.remove("light", "dark");
		el.dataset.theme = next;
		el.classList.add(next);
	}

	return (
		<button
			type="button"
			onClick={toggle}
			title="切换明暗主题"
			className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
		>
			{theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
		</button>
	);
}
