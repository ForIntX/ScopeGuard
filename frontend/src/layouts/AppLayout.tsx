import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  ArrowUpRight,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Code2,
  Menu,
  Sparkles,
  X,
  LogOut,
} from "lucide-react";
import { Brand } from "../components/Brand";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { navigation } from "../app/navigation";
import { apiBase } from "../lib/api";
import { useConnection } from "../lib/useConnection";
import { useAuth } from "../app/AuthContext";
import { useWorkspace } from "../app/WorkspaceContext";
import { roleLabels } from "../lib/types";

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const workspace = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [contentVersion, setContentVersion] = useState(0);
  const connection = useConnection();
  const pageName =
    navigation.find(
      (item) =>
        item.path === location.pathname ||
        (item.path !== "/" && location.pathname.startsWith(item.path + "/")),
    )?.label || "Sayfa bulunamadı";
  const toggleRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mobile = window.matchMedia("(max-width: 767px)");
    const update = () => {
      if (sidebarRef.current)
        sidebarRef.current.inert = mobile.matches && !mobileOpen;
      if (!mobile.matches) setMobileOpen(false);
    };
    update();
    mobile.addEventListener("change", update);
    return () => mobile.removeEventListener("change", update);
  }, [mobileOpen]);
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebarRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        toggleRef.current?.focus();
      }
      if (event.key === "Tab") {
        const items =
          sidebarRef.current?.querySelectorAll<HTMLElement>("a, button");
        if (!items?.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
    };
  }, [mobileOpen]);

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        İçeriğe geç
      </a>
      {mobileOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Menüyü kapat"
          onClick={() => setMobileOpen(false)}
          tabIndex={-1}
        />
      )}
      <aside
        ref={sidebarRef}
        id="sidebar"
        className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}
        aria-label="Ana gezinme"
      >
        <div className="sidebar-brand">
          <Link to="/" aria-label="ScopeGuard ana panel">
            <Brand />
          </Link>
          <button
            className="mobile-close icon-button"
            aria-label="Menüyü kapat"
            onClick={() => {
              setMobileOpen(false);
              toggleRef.current?.focus();
            }}
          >
            <X size={20} />
          </button>
        </div>
        <div className="workspace-switch">
          <span className="workspace-symbol">
            <Code2 size={20} />
          </span>
          <label className="workspace-select">
            <span>Aktif proje</span>
            <select
              aria-label="Aktif proje"
              value={workspace.project?.id || ""}
              onChange={(event) => {
                workspace.selectProject(event.target.value);
                setContentVersion((value) => value + 1);
                if (location.pathname.startsWith("/depolar/"))
                  navigate("/depolar");
                if (location.pathname.startsWith("/sprint-analizi/"))
                  navigate("/sprint-analizi");
              }}
            >
              <option value="" disabled>
                Proje seçin
              </option>
              {workspace.projects.map((project) => (
                <option value={project.id} key={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <ChevronsUpDown size={15} aria-hidden="true" />
        </div>
        <nav>
          <span className="nav-label">GENEL BAKIŞ</span>
          {navigation
            .filter((item) => item.section === "overview")
            .map((item) => (
              <NavItem key={item.path} item={item} />
            ))}
          <span className="nav-label">GELİŞTİRME</span>
          {navigation
            .filter((item) => item.section === "work")
            .map((item) => (
              <NavItem key={item.path} item={item} />
            ))}
          <span className="nav-label">ANALİZ & RAPORLAMA</span>
          {navigation
            .filter((item) => item.section === "analysis")
            .map((item) => (
              <NavItem key={item.path} item={item} />
            ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span>
              <Sparkles size={15} /> Daha iyi kod. Daha net hedefler.
            </span>
            <p>
              Kod kalitesi ve sprint uyumu,
              <br />
              aynı çalışma alanında.
            </p>
          </div>
          <NavItem
            item={navigation.find((item) => item.section === "settings")!}
          />
          <a
            className="nav-item"
            href={`${apiBase}/docs`}
            target="_blank"
            rel="noreferrer"
          >
            <CircleHelp size={18} />
            <span>API Dokümantasyonu</span>
            <ArrowUpRight size={14} />
          </a>
          <div className="workspace-footer">
            <span className="workspace-avatar">
              {user?.name.slice(0, 2).toUpperCase()}
            </span>
            <span>
              {user?.name}
              <small>{user ? roleLabels[user.role] : ""}</small>
            </span>
            <button
              className="icon-button"
              onClick={logout}
              aria-label="Çıkış yap"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              ref={toggleRef}
              className="mobile-toggle icon-button"
              aria-label="Menüyü aç"
              aria-controls="sidebar"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb-workspace">Çalışma alanı</span>
            <ChevronRight size={14} />
            <span>{pageName}</span>
          </div>
          <div className="topbar-right">
            <ConnectionBadge state={connection.state} />
            <Link to="/projeler" className="phase-badge">
              {workspace.project?.name || "Proje oluştur"}
            </Link>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <Outlet key={contentVersion} context={connection} />
        </main>
        <footer className="main-footer">
          <span>
            ScopeGuard <span className="footer-dot">·</span> Kodunuzun ve
            sprintinizin izinde.
          </span>
          <span>
            Bitirme Projesi <span className="footer-dot">/</span> 2026
          </span>
        </footer>
      </div>
    </div>
  );
}

function NavItem({ item }: { item: (typeof navigation)[number] }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      end={item.path === "/"}
      className={({ isActive }) => `nav-item ${isActive ? "nav-active" : ""}`}
    >
      <Icon size={19} strokeWidth={1.7} />
      <span>{item.label}</span>
    </NavLink>
  );
}
