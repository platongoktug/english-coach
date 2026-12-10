import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppProvider, useApp } from "./context";
import Home from "./pages/Home";
import Learn from "./pages/Learn";
import SessionPage from "./pages/SessionPage";
import Review from "./pages/Review";
import Words from "./pages/Words";
import ProgressPage from "./pages/ProgressPage";
import Settings from "./pages/Settings";
import Onboarding from "./pages/Onboarding";

const NAV = [
  { to: "/", label: "Bugün", icon: "🏠" },
  { to: "/learn", label: "Öğren", icon: "🎓" },
  { to: "/review", label: "Tekrar", icon: "🔁" },
  { to: "/words", label: "Kelimeler", icon: "📚" },
  { to: "/progress", label: "İlerleme", icon: "📈" },
];

function Shell() {
  const { meta, profile, error } = useApp();
  const loc = useLocation();
  const inSession = loc.pathname.startsWith("/session/");

  if (error && !meta) {
    return (
      <div className="center-screen">
        <h2>Bağlantı sorunu</h2>
        <p className="muted">{error}</p>
        <p className="muted small">Sunucu bir erişim anahtarı istiyorsa Ayarlar'dan gir.</p>
        <NavLink className="btn" to="/settings">Ayarlar</NavLink>
        <Routes><Route path="/settings" element={<Settings />} /></Routes>
      </div>
    );
  }
  if (!meta || !profile) return <div className="center-screen"><div className="spinner" /></div>;
  if (!profile.onboarded && loc.pathname !== "/welcome" && loc.pathname !== "/settings") return <Navigate to="/welcome" replace />;

  return (
    <div className={`app ${inSession ? "in-session" : ""}`}>
      <header className="topbar">
        <NavLink to="/" className="brand"><img src="/icon.svg" alt="" /> English Coach</NavLink>
        <span className="provider-pill" title="Kullanılan model">{meta.llm.provider === "mock" ? "demo" : meta.llm.model}</span>
        <NavLink to="/settings" className="icon-btn" aria-label="Ayarlar">⚙️</NavLink>
      </header>
      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/welcome" element={<Onboarding />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/session/:id" element={<SessionPage />} />
          <Route path="/review" element={<Review />} />
          <Route path="/words" element={<Words />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      {!inSession && (
        <nav className="bottomnav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>
              <span aria-hidden>{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
