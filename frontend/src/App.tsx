import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { PROVIDERS } from "./core/llm";
import { AppProvider, useApp } from "./store";
import Home from "./pages/Home";
import Learn from "./pages/Learn";
import SessionPage from "./pages/SessionPage";
import Review from "./pages/Review";
import Words from "./pages/Words";
import ProgressPage from "./pages/ProgressPage";
import Settings from "./pages/Settings";
import Welcome from "./pages/Welcome";

const NAV = [
  { to: "/", label: "Bugün", icon: "🏠" },
  { to: "/learn", label: "Dersler", icon: "🎓" },
  { to: "/review", label: "Tekrar", icon: "🔁" },
  { to: "/words", label: "Kelimelerim", icon: "📚" },
  { to: "/progress", label: "İlerleme", icon: "📈" },
  { to: "/settings", label: "Ayarlar", icon: "⚙️" },
];

function Shell() {
  const { profile, settings, due, streak } = useApp();
  const loc = useLocation();
  if (!profile || !settings) return <div className="center"><div className="spinner" /></div>;
  if (!profile.onboarded && loc.pathname !== "/welcome") return <Navigate to="/welcome" replace />;
  if (loc.pathname === "/welcome") return <main className="main"><Welcome /></main>;
  const demo = settings.provider === "mock";
  const model = demo ? "Demo modu" : settings.model || PROVIDERS[settings.provider].defaultModel;

  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />English Coach</NavLink>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === "/"} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <span aria-hidden>{n.icon}</span>{n.label}
            {n.to === "/review" && due > 0 && <span className="count" aria-label={`${due} kart bekliyor`}>{due}</span>}
          </NavLink>
        ))}
        <div className="sidebar-foot">
          {streak > 0 && <span>🔥 {streak} gün üst üste</span>}
          <NavLink to="/settings" className="model-chip" title="Koçun kullandığı model"><i className={demo ? "demo" : ""} />{model}</NavLink>
        </div>
      </aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/session/:id" element={<SessionPage />} />
          <Route path="/review" element={<Review />} />
          <Route path="/words" element={<Words />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      {!loc.pathname.startsWith("/session/") && (
        <nav className="bottomnav">
          {NAV.filter((n) => n.to !== "/settings").map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>
              <span aria-hidden>{n.icon}</span>{n.label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return <AppProvider><Shell /></AppProvider>;
}
