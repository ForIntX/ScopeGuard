import { useState, type FormEvent } from "react";
import { FolderKanban, Plus, Pencil, Trash2, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useWorkspace } from "../app/WorkspaceContext";
import { useAuth } from "../app/AuthContext";
import { api } from "../lib/api";
import type { Project } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
import { ErrorMessage, LoadingState, Badge } from "../components/Feedback";

export function ProjectsPage() {
  const workspace = useWorkspace();
  const { user } = useAuth();
  const manage = user?.role !== "developer";
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const project = await api<Project>(
        editing === "new"
          ? "/projects"
          : `/projects/${(editing as Project).id}`,
        {
          method: editing === "new" ? "POST" : "PUT",
          body: JSON.stringify(data),
        },
      );
      workspace.selectProject(project.id);
      workspace.reload();
      setEditing(null);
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
      await api(`/projects/${deleting!.id}`, { method: "DELETE" });
      workspace.reload();
      setDeleting(null);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader
        title="Projeler"
        description="Ekiplerinizi ve depolarınızı ayrı projelerde düzenleyin."
        actions={
          manage && (
            <button
              className="button button-primary"
              onClick={() => {
                setError(null);
                setEditing("new");
              }}
            >
              <Plus size={17} />
              Proje oluştur
            </button>
          )
        }
      />
      <ErrorMessage
        message={editing || deleting ? null : error || workspace.error}
      />
      {workspace.loading ? (
        <LoadingState />
      ) : workspace.projects.length ? (
        <div className="project-grid">
          {workspace.projects.map((project) => (
            <article className="panel project-card" key={project.id}>
              <div className="project-card-head">
                <span className="metric-icon blue">
                  <FolderKanban size={22} />
                </span>
                {workspace.project?.id === project.id && (
                  <Badge tone="blue">Aktif proje</Badge>
                )}
              </div>
              <h2>{project.name}</h2>
              <p>
                {project.description || "Henüz proje açıklaması eklenmedi."}
              </p>
              <div className="project-card-actions">
                <Link
                  to="/depolar"
                  className="text-link"
                  onClick={() => workspace.selectProject(project.id)}
                >
                  Depoları görüntüle <ArrowRight size={15} />
                </Link>
                {manage && (
                  <div>
                    <button
                      className="icon-button"
                      aria-label={`${project.name} düzenle`}
                      onClick={() => {
                        setError(null);
                        setEditing(project);
                      }}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      className="icon-button danger"
                      aria-label={`${project.name} sil`}
                      onClick={() => {
                        setError(null);
                        setDeleting(project);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <section className="panel">
          <EmptyState
            icon={FolderKanban}
            title="İlk projenizi oluşturun"
            description={
              manage
                ? "Depolarınızı ve sprintlerinizi bir proje altında toplayarak başlayın."
                : "Yöneticiniz sizi bir projeye eklediğinde burada görebilirsiniz."
            }
          />
        </section>
      )}
      {editing && (
        <Modal
          title={editing === "new" ? "Yeni proje" : "Projeyi düzenle"}
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <form className="dialog-form" onSubmit={save}>
            <ErrorMessage message={error} />
            <label>
              Proje adı
              <input
                name="name"
                required
                minLength={2}
                maxLength={200}
                defaultValue={editing === "new" ? "" : editing.name}
                autoFocus
              />
            </label>
            <label>
              Açıklama
              <textarea
                name="description"
                maxLength={4000}
                rows={4}
                defaultValue={editing === "new" ? "" : editing.description}
              />
            </label>
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setEditing(null)}
                disabled={busy}
              >
                Vazgeç
              </button>
              <button className="button button-primary" disabled={busy}>
                {busy ? "Kaydediliyor…" : "Kaydet"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal
          title="Projeyi sil"
          onClose={() => {
            if (!busy) setDeleting(null);
          }}
        >
          <div className="dialog-form">
            <p>
              <strong>{deleting.name}</strong> ve projeye ait depolar silinecek.
              Bu işlem geri alınamaz.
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
                Projeyi sil
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
