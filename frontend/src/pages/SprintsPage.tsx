import { DeleteButton } from "../components/DeleteButton";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Target, Plus, CalendarDays, ArrowRight } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { useAuth } from "../app/AuthContext";
import { useResource } from "../lib/useResource";
import { api } from "../lib/api";
import type { Sprint } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
import { Badge, ErrorMessage, LoadingState } from "../components/Feedback";

export const sprintStatuses: Record<string, string> = {
  planned: "Planlandı",
  active: "Aktif",
  completed: "Tamamlandı",
};

export function SprintForm({
  sprint,
  onSaved,
  onClose,
}: {
  sprint?: Sprint;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { project } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
  }).format(new Date());
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const data = {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      project_id: project!.id,
    };
    try {
      await api(sprint ? `/sprints/${sprint.id}` : "/sprints", {
        method: sprint ? "PUT" : "POST",
        body: JSON.stringify(data),
      });
      onSaved();
      onClose();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={sprint ? "Sprint'i düzenle" : "Yeni sprint"}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="dialog-form" onSubmit={save}>
        <ErrorMessage message={error} />
        <label>
          Sprint adı
          <input
            name="name"
            required
            minLength={2}
            maxLength={200}
            defaultValue={sprint?.name || ""}
            autoFocus
          />
        </label>
        <label>
          Sprint hedefi
          <textarea
            name="goal"
            rows={4}
            required
            minLength={3}
            maxLength={5000}
            placeholder="Bu sprint sonunda ulaşılacak sonuç…"
            defaultValue={sprint?.goal || ""}
          />
        </label>
        <div className="form-columns">
          <label>
            Başlangıç
            <input
              name="start_date"
              type="date"
              required
              defaultValue={sprint?.start_date || today}
            />
          </label>
          <label>
            Bitiş
            <input
              name="end_date"
              type="date"
              required
              defaultValue={sprint?.end_date || today}
            />
          </label>
        </div>
        <label>
          Durum
          <select name="status" defaultValue={sprint?.status || "planned"}>
            {Object.entries(sprintStatuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={busy}
          >
            Vazgeç
          </button>
          <button className="button button-primary" disabled={busy}>
            {busy ? "Kaydediliyor…" : "Sprint'i kaydet"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function SprintsPage() {
  const { project } = useWorkspace();
  const { user } = useAuth();
  const sprints = useResource<Sprint[]>(
    project ? `/sprints?project_id=${project.id}` : null,
    [],
  );
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState("");
  const rows = sprints.data.filter(
    (sprint) => !status || sprint.status === status,
  );
  return (
    <>
      <PageHeader
        title="Sprint Analizi"
        description="Planlanan hedeflerle gerçek geliştirme çıktıları arasındaki bağı görün."
        actions={
          user?.role !== "developer" && (
            <button
              className="button button-primary"
              disabled={!project}
              onClick={() => setAdding(true)}
            >
              <Plus size={17} />
              Sprint oluştur
            </button>
          )
        }
      />
      <ErrorMessage message={sprints.error} />
      <div className="filter-row">
        <select
          aria-label="Sprint durumu"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Tüm sprintler</option>
          {Object.entries(sprintStatuses).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {sprints.loading ? (
        <LoadingState />
      ) : rows.length ? (
        <div className="project-grid">
          {rows.map((sprint) => (
            <article className="panel project-card" key={sprint.id}>
              <div className="project-card-head">
                <span className="metric-icon violet">
                  <Target size={22} />
                </span>
                <Badge
                  tone={
                    sprint.status === "active"
                      ? "blue"
                      : sprint.status === "completed"
                        ? "green"
                        : "neutral"
                  }
                >
                  {sprintStatuses[sprint.status]}
                </Badge>
              </div>
              <h2>{sprint.name}</h2>
              <p>{sprint.goal}</p>
              <div className="repository-details">
                <span>
                  <CalendarDays size={14} />
                  {sprint.start_date} — {sprint.end_date}
                </span>
              </div>
              <div className="project-card-actions">
                <Link className="text-link" to={`/sprint-analizi/${sprint.id}`}>
                  Sprint'i incele <ArrowRight size={15} />
                </Link>
                <DeleteButton
                  resource="sprints"
                  id={sprint.id}
                  name={sprint.name}
                  onDeleted={sprints.refresh}
                />
              </div>
            </article>
          ))}
        </div>
      ) : (
        <section className="panel">
          <EmptyState
            icon={Target}
            title="Henüz sprint yok"
            description="Sprint hedefini ve tarihlerini tanımlayın, ardından Issues sayfasından görevleri sprint'e bağlayın."
          />
        </section>
      )}
      {adding && (
        <SprintForm
          onSaved={sprints.refresh}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
