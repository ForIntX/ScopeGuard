import { DeleteButton } from "../components/DeleteButton";
import { Pagination, usePagination } from "../components/Pagination";
import { useState, type FormEvent } from "react";
import { ListTodo, Plus, Search, Pencil, CheckCheck } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { useAuth } from "../app/AuthContext";
import { useResource } from "../lib/useResource";
import { api } from "../lib/api";
import type { Sprint, Task } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
import { Badge, ErrorMessage, LoadingState } from "../components/Feedback";

const labels: Record<string, string> = {
  open: "Açık",
  in_progress: "Devam ediyor",
  completed: "Tamamlandı",
};

export function IssuesPage() {
  const { project } = useWorkspace();
  const { user } = useAuth();
  const integrations = useResource<{ jira_configured?: boolean } | null>(
    project ? `/integrations?project_id=${project.id}` : null,
    null,
  );
  const tasks = useResource<Task[]>(
    project ? `/issues?project_id=${project.id}` : null,
    [],
  );
  const sprints = useResource<Sprint[]>(
    project ? `/sprints?project_id=${project.id}` : null,
    [],
  );
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [sprintId, setSprintId] = useState("");
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const manage = user?.role !== "developer";
  async function syncJira() {
    if (!project) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/integrations/jira/sync?project_id=${project.id}`, {
        method: "POST",
      });
      tasks.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const data = {
      ...values,
      project_id: project!.id,
      sprint_id: values.sprint_id || null,
    };
    try {
      await api(
        editing === "new" ? "/issues" : `/issues/${(editing as Task).id}`,
        {
          method: editing === "new" ? "POST" : "PUT",
          body: JSON.stringify(data),
        },
      );
      tasks.refresh();
      setEditing(null);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const filtered = tasks.data.filter(
    (task) =>
      (!status || task.status === status) &&
      (!sprintId || task.sprint_id === sprintId) &&
      (task.title + task.assignee + (task.external_id || ""))
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const task = editing && editing !== "new" ? editing : null;
  const pagination = usePagination(
    filtered,
    JSON.stringify([query, status, sprintId]),
  );
  return (
    <>
      <PageHeader
        title="Issues"
        description="Görevleri planlayın, sprintlere bağlayın ve tamamlanma durumunu takip edin."
        actions={
          manage && (
            <>
              {project && integrations.data?.jira_configured && (
                <button
                  className="button button-secondary"
                  disabled={busy}
                  onClick={syncJira}
                >
                  Jira'dan eşitle
                </button>
              )}
              <button
                className="button button-primary"
                disabled={!project || busy}
                onClick={() => {
                  setError(null);
                  setEditing("new");
                }}
              >
                <Plus size={17} />
                Görev oluştur
              </button>
            </>
          )
        }
      />
      <ErrorMessage
        message={
          editing
            ? null
            : error || tasks.error || sprints.error || integrations.error
        }
      />
      <div className="mini-summary">
        <span>
          <ListTodo size={17} />
          {tasks.data.length} görev
        </span>
        <span>
          <CheckCheck size={17} />
          {tasks.data.filter((task) => task.status === "completed").length}{" "}
          tamamlandı
        </span>
      </div>
      <div className="filter-row">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Görev ara"
            placeholder="Görev veya atanan kişi ara…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Görev durumu"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Tüm durumlar</option>
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Görev sprinti"
          value={sprintId}
          onChange={(e) => setSprintId(e.target.value)}
        >
          <option value="">Tüm sprintler</option>
          {sprints.data.map((sprint) => (
            <option key={sprint.id} value={sprint.id}>
              {sprint.name}
            </option>
          ))}
        </select>
      </div>
      <section className="panel">
        {tasks.loading ? (
          <LoadingState />
        ) : filtered.length ? (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Görev</th>
                  <th>Sprint</th>
                  <th>Atanan</th>
                  <th>Durum</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pagination.items.map((task) => (
                  <tr key={task.id}>
                    <td>
                      <span className="table-title">
                        {task.external_id &&
                          `${/^\d+$/.test(task.external_id) ? "#" : ""}${task.external_id} `}
                        {task.title}
                      </span>
                      <small>
                        {task.external_id &&
                        !task.repository_id &&
                        !/^\d+$/.test(task.external_id)
                          ? "Jira"
                          : task.labels.join(" · ") ||
                            (task.external_id ? "Depo görevi" : "Manuel görev")}
                      </small>
                    </td>
                    <td>
                      {sprints.data.find(
                        (sprint) => sprint.id === task.sprint_id,
                      )?.name || "Planlanmadı"}
                    </td>
                    <td>{task.assignee || "Atanmadı"}</td>
                    <td>
                      <Badge
                        tone={
                          task.status === "completed"
                            ? "green"
                            : task.status === "in_progress"
                              ? "blue"
                              : "neutral"
                        }
                      >
                        {labels[task.status]}
                      </Badge>
                    </td>
                    <td>
                      {manage && (
                        <button
                          className="icon-button"
                          aria-label={`${task.title} düzenle`}
                          onClick={() => {
                            setError(null);
                            setEditing(task);
                          }}
                        >
                          <Pencil size={16} />
                        </button>
                      )}
                      <DeleteButton
                        resource="issues"
                        name={task.title}
                        id={task.id}
                        disabled={busy}
                        onDeleted={tasks.refresh}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={ListTodo}
            title={
              tasks.data.length ? "Filtreye uygun görev yok" : "Henüz görev yok"
            }
            description="Manuel görev oluşturabilir veya GitHub, GitLab ve Jira görevlerini eşitleyebilirsiniz."
          />
        )}
        {!tasks.loading && <Pagination {...pagination} />}
      </section>
      {editing && (
        <Modal
          title={editing === "new" ? "Yeni görev" : "Görevi düzenle"}
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <form className="dialog-form" onSubmit={save}>
            <ErrorMessage message={error} />
            <label>
              Görev başlığı
              <input
                name="title"
                required
                minLength={2}
                maxLength={500}
                defaultValue={task?.title || ""}
                autoFocus
              />
            </label>
            <label>
              Açıklama
              <textarea
                name="description"
                rows={3}
                maxLength={5000}
                defaultValue={task?.description || ""}
              />
            </label>
            <div className="form-columns">
              <label>
                Durum
                <select name="status" defaultValue={task?.status || "open"}>
                  {Object.entries(labels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Atanan kişi
                <input
                  name="assignee"
                  maxLength={200}
                  defaultValue={task?.assignee || ""}
                />
              </label>
            </div>
            <label>
              Sprint
              <select name="sprint_id" defaultValue={task?.sprint_id || ""}>
                <option value="">Sprint dışında</option>
                {sprints.data.map((sprint) => (
                  <option key={sprint.id} value={sprint.id}>
                    {sprint.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="form-note">
              Değişiklikler ScopeGuard'da tutulur; uzak kaynağa geri yazılmaz.
            </p>
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Vazgeç
              </button>
              <button className="button button-primary" disabled={busy}>
                {busy ? "Kaydediliyor…" : "Görevi kaydet"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
