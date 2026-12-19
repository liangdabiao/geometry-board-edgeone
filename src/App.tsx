import { useEffect, useState } from "react";
import { AuthProvider } from "./auth";
import { LandingPage } from "./pages/Landing";
import { DrawPage } from "./pages/Draw";
import { DrawingsPage } from "./pages/Drawings";
import { SettingsPage } from "./pages/Settings";
import { AdminPage } from "./pages/Admin";
import { ForgotPasswordPage } from "./pages/ForgotPassword";

// 极简 hash 路由:零服务端配置,EdgeOne 静态托管直接可用
function currentRoute(): string {
  const h = window.location.hash.replace(/^#/, "") || "/";
  return h.startsWith("/") ? h : "/" + h;
}

export default function App() {
  const [route, setRoute] = useState(currentRoute());

  useEffect(() => {
    const onHash = () => {
      setRoute(currentRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // 页面组件:按 hash 路由渲染
  let page: React.ReactNode;
  if (route === "/draw") page = <DrawPage />;
  else if (route === "/drawings") page = <DrawingsPage />;
  else if (route === "/settings") page = <SettingsPage />;
  else if (route === "/admin") page = <AdminPage />;
  else if (route === "/forgot-password") page = <ForgotPasswordPage />;
  else page = <LandingPage />;

  return (
    <AuthProvider>
      {page}
    </AuthProvider>
  );
}

export { currentRoute };
