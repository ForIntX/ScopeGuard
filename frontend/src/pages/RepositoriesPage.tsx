import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  FolderGit2,
  GitBranch,
  Plus,
  Search,
  ArrowUpRight,
  Trash2,
} from "lucide-react";
import { useAuth } from "../app/AuthContext";
import { useWorkspace } from "../app/WorkspaceContext";
import { useResource } from "../lib/useResource";
import { api } from "../lib/api";
import { dateLabel, type Repository } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
import { ErrorMessage, LoadingState, Badge } from "../components/Feedback";

export function RepositoriesPage() {
  const { project } = useWorkspace();
  const { user } = useAuth();
  const resource = useResource<Repository[]>(
    project ? `/repositories?project_id=${project.id}` : null,
    [],
  );
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Repository | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const data = {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      project_id: project!.id,
    };
    try {
      await api("/repositories", {
        method: "POST",
        body: JSON.stringify(data),
      });
      resource.refresh();
      setAdding(false);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api(`/repositories/${deleting!.id}`, { method: "DELETE" });
      resource.refresh();
      setDeleting(null);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const filtered = resource.data.filter((repo) =>
    `${repo.owner}/${repo.repo_name}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeader
        title="Depolar"
        description={
          project
            ? `${project.name} · Kaynak kodunuzun kalite ve güvenlik takibi.`
            : "Bir proje seçerek depolarınızı yönetin."
        }
        actions={
          user?.role !== "developer" && (
            <button
              className="button button-primary"
              onClick={() => {
                setError(null);
                setAdding(true);
              }}
              disabled={!project}
            >
              <Plus size={17} />
              Depo ekle
            </button>
          )
        }
      />
      <ErrorMessage
        message={adding || deleting ? null : error || resource.error}
      />
      {!project ? (
        <section className="panel">
          <EmptyState
            icon={FolderGit2}
            title="Önce bir proje seçin"
            description="Depoları bağlayabilmek için bir çalışma projesi gerekli."
          >
            <Link to="/projeler" className="button button-primary">
              Projelere git
            </Link>
          </EmptyState>
        </section>
      ) : (
        <>
          <div className="list-toolbar">
            <label className="search-field">
              <Search size={16} />
              <input
                aria-label="Depo ara"
                placeholder="Depo adı veya sahibi ile ara…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <span>{resource.data.length} depo</span>
          </div>
          {resource.loading ? (
            <LoadingState />
          ) : resource.data.length ? (
            <div className="repository-grid">
              {filtered.map((repo) => (
                <article key={repo.id} className="panel repository-card">
                  <div className="project-card-head">
                    <span className="metric-icon blue">
                      <FolderGit2 size={22} />
                    </span>
                    <Badge tone="blue">
                      {repo.provider === "gitlab" ? "GitLab" : "GitHub"}
                    </Badge>
                    <Badge tone={repo.last_synced_at ? "green" : "neutral"}>
                      {repo.last_synced_at ? "Senkronize" : "Yeni depo"}
                    </Badge>
                  </div>
                  <h2>{repo.repo_name}</h2>
                  <p>
                    {repo.owner} / {repo.repo_name}
                  </p>
                  <div className="repository-details">
                    <span>
                      <GitBranch size={14} />
                      {repo.default_branch}
                    </span>
                    <span>Son eşitleme: {dateLabel(repo.last_synced_at)}</span>
                  </div>
                  <div className="project-card-actions">
                    <Link to={`/depolar/${repo.id}`} className="text-link">
                      Depoyu incele <ArrowUpRight size={15} />
                    </Link>
                    {user?.role !== "developer" && (
                      <button
                        className="icon-button danger"
                        aria-label={`${repo.repo_name} sil`}
                        onClick={() => {
                          setError(null);
                          setDeleting(repo);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {!filtered.length && (
                <p className="search-empty">Aramanıza uygun depo bulunamadı.</p>
              )}
            </div>
          ) : (
            <section className="panel">
              <EmptyState
                icon={FolderGit2}
                title="Henüz bir depo bağlı değil"
                description="GitHub veya GitLab depo bilgilerini ekleyerek başlayın; erişim tokenını Ayarlar'dan tanımlayabilirsiniz."
              />
            </section>
          )}
        </>
      )}
      {adding && (
        <Modal
          title="Yeni depo ekle"
          onClose={() => {
            if (!busy) setAdding(false);
          }}
        >
          <form className="dialog-form" onSubmit={save}>
            <ErrorMessage message={error} />
            <label>
              Proje
              <input value={project?.name || ""} disabled />
            </label>
            <label>
              Sağlayıcı
              <select name="provider" defaultValue="github">
                <option value="github">GitHub</option>
                <option value="gitlab">GitLab</option>
              </select>
            </label>
            <label>
              Depo sahibi
              <input
                name="owner"
                placeholder="ör. burak veya grup/alt-grup"
                required
                pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{0,38}(/[A-Za-z0-9][A-Za-z0-9_.\-]{0,38}){0,4}"
                maxLength={150}
                autoFocus
              />
            </label>
            <label>
              Depo adı
              <input
                name="repo_name"
                placeholder="ör. backend-api"
                required
                pattern="[A-Za-z0-9_.\-]{1,100}"
                maxLength={100}
              />
            </label>
            <label>
              Varsayılan dal
              <input
                name="default_branch"
                defaultValue="main"
                required
                maxLength={200}
              />
            </label>
            <div className="dialog-actions">
              <button
                className="button button-secondary"
                type="button"
                disabled={busy}
                onClick={() => setAdding(false)}
              >
                Vazgeç
              </button>
              <button className="button button-primary" disabled={busy}>
                {busy ? "Ekleniyor…" : "Depoyu ekle"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal
          title="Depoyu kaldır"
          onClose={() => {
            if (!busy) setDeleting(null);
          }}
        >
          <div className="dialog-form">
            <p>
              <strong>
                {deleting.owner}/{deleting.repo_name}
              </strong>{" "}
              çalışma alanından kaldırılacak. Uzak depo silinmez.
            </p>
            <ErrorMessage message={error} />
            <div className="dialog-actions">
              <button
                className="button button-secondary"
                onClick={() => setDeleting(null)}
                disabled={busy}
              >
                Vazgeç
              </button>
              <button
                className="button button-danger"
                onClick={() => {
                  void remove();
                }}
                disabled={busy}
              >
                Depoyu kaldır
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
