import { DeleteButton } from "../components/DeleteButton";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Activity, FileText, Pencil, Target, CheckCheck } from "lucide-react";
import { useAuth } from "../app/AuthContext";
import { useResource } from "../lib/useResource";
import { api } from "../lib/api";
import type { Sprint, SprintResult, Task } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Badge, ErrorMessage, LoadingState } from "../components/Feedback";
import { EmptyState } from "../components/EmptyState";
import { SprintForm, sprintStatuses } from "./SprintsPage";

type Detail = {
  sprint: Sprint;
  tasks: Task[];
  analysis: { result: SprintResult; created_at: string } | null;
};

export function SprintDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { user } = useAuth();
  const resource = useResource<Detail | null>(`/sprints/${id}`, null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [reportReady, setReportReady] = useState(false);
  async function run(report = false) {
    setBusy(true);
    setError(null);
    setReportReady(false);
    try {
      await api(report ? `/reports/sprint/${id}` : `/sprints/${id}/analyze`, {
        method: "POST",
      });
      resource.refresh();
      if (report) setReportReady(true);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const detail = resource.data;
  if (!detail)
    return (
      <>
        <ErrorMessage message={resource.error} />
        {resource.loading && <LoadingState />}
      </>
    );
  const result = detail.analysis?.result;
  const breakdown = result
    ? ([
        ["Görev tamamlama", result.task_completion_score, "%40"],
        ["Commit / PR uyumu", result.code_alignment_score, "%30"],
        ["Semantik uyum", result.semantic_alignment_score, "%20"],
      ] as const)
    : [];
  return (
    <>
      <PageHeader
        title={detail.sprint.name}
        description={`${detail.sprint.start_date} — ${detail.sprint.end_date} · ${sprintStatuses[detail.sprint.status]}`}
        actions={
          <>
            <DeleteButton
              resource="sprints"
              id={detail.sprint.id}
              name={detail.sprint.name}
              disabled={busy}
              onDeleted={() => navigate("/sprint-analizi", { replace: true })}
            />
            {user?.role !== "developer" && (
              <button
                className="button button-secondary"
                onClick={() => setEditing(true)}
              >
                <Pencil size={15} />
                Düzenle
              </button>
            )}
            <button
              className="button button-primary"
              disabled={busy}
              onClick={() => {
                void run();
              }}
            >
              <Activity size={16} />
              {busy ? "İşleniyor…" : "Uyumu analiz et"}
            </button>
          </>
        }
      />
      <ErrorMessage message={error || resource.error} />
      {reportReady && (
        <div className="success-message">
          PDF rapor oluşturuldu.{" "}
          <Link to="/raporlar">Raporları görüntüle →</Link>
        </div>
      )}
      <section className="panel sprint-goal">
        <span className="metric-icon violet">
          <Target size={22} />
        </span>
        <div>
          <h2>Sprint hedefi</h2>
          <p>{detail.sprint.goal}</p>
        </div>
      </section>
      <div className="details-grid section-gap">
        <section className="panel">
          <div className="panel-heading">
            <h2>Uyum değerlendirmesi</h2>
            {result && (
              <Badge tone="blue">
                {result.ai_generated
                  ? "AI · " + result.provider
                  : "Deterministik analiz"}
              </Badge>
            )}
          </div>
          {result ? (
            <div className="detail-body">
              <div className="score-display">
                <strong>{result.score ?? "—"}</strong>
                <span>/ 100</span>
              </div>
              <p>{result.explanation}</p>
              {result.warnings?.map((warning) => (
                <p key={warning} className="form-note" role="status">
                  {warning}
                </p>
              ))}
              {breakdown.map(([name, score, weight]) => (
                <div className="score-row" key={name}>
                  <div>
                    <span>{name}</span>
                    <span>
                      {score}% · {weight} ağırlık
                    </span>
                  </div>
                  <div className="progress-track">
                    <i style={{ width: `${score}%` }} />
                  </div>
                </div>
              ))}
              <p>
                Kapsam dışı iş cezası:{" "}
                <strong>{result.unplanned_work_penalty} / 10</strong>
              </p>
              <p>
                Skor = 0,40 × tamamlama + 0,30 × kod uyumu + 0,20 × semantik
                uyum + 10 − kapsam dışı ceza.
              </p>
            </div>
          ) : (
            <EmptyState
              icon={Activity}
              title="Sprint henüz analiz edilmedi"
              description="Görevleri sprint'e bağlayın ve uyumu analiz ederek skor bileşenlerini görün."
            />
          )}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>Sprint özeti</h2>
          </div>
          <div className="detail-body">
            <div className="summary-line">
              <span>Planlanan görev</span>
              <strong>{detail.tasks.length}</strong>
            </div>
            <div className="summary-line">
              <span>Tamamlanan</span>
              <strong>
                {detail.tasks.filter((t) => t.status === "completed").length}
              </strong>
            </div>
            <div className="summary-line">
              <span>Bağlı commit</span>
              <strong>{result?.linked_commits ?? "—"}</strong>
            </div>
            <div className="summary-line">
              <span>Bağlı PR</span>
              <strong>{result?.linked_prs ?? "—"}</strong>
            </div>
            <Link to="/issues" className="button button-secondary">
              Görevleri yönet
            </Link>
            {user?.role !== "developer" && (
              <button
                className="button button-primary section-gap"
                disabled={busy || !detail.tasks.length}
                onClick={() => {
                  void run(true);
                }}
              >
                <FileText size={16} />
                PDF rapor oluştur
              </button>
            )}
          </div>
        </section>
      </div>
      <section className="panel section-gap">
        <div className="panel-heading">
          <h2>Sprint görevleri</h2>
          <span className="count-badge">{detail.tasks.length}</span>
        </div>
        {detail.tasks.length ? (
          <table className="data-table">
            <tbody>
              {detail.tasks.map((task) => (
                <tr key={task.id}>
                  <td>
                    {task.title}
                    <small>{task.assignee || "Atanmamış"}</small>
                  </td>
                  <td>
                    <Badge
                      tone={task.status === "completed" ? "green" : "blue"}
                    >
                      {task.status === "completed"
                        ? "Tamamlandı"
                        : task.status === "in_progress"
                          ? "Devam ediyor"
                          : "Açık"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            icon={CheckCheck}
            title="Sprint'e görev ekleyin"
            description="Issues sayfasında görev oluştururken veya düzenlerken bu sprint'i seçebilirsiniz."
          />
        )}
      </section>
      {result && (
        <div className="work-breakdown section-gap">
          {[
            ["Uyumlu çalışma", result.aligned_work],
            ["Kapsam dışı olabilecek çalışma", result.unrelated_work],
            ["Tamamlanmayan görevler", result.incomplete_tasks],
          ].map(([name, items]) => (
            <section className="panel" key={String(name)}>
              <div className="panel-heading">
                <h2>{String(name)}</h2>
              </div>
              <div className="detail-body">
                {(items as string[]).length ? (
                  <ul className="simple-list">
                    {(items as string[]).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p>Bu grupta kayıt yok.</p>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
      {editing && (
        <SprintForm
          sprint={detail.sprint}
          onSaved={resource.refresh}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
