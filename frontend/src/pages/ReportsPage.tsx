import { DeleteButton } from "../components/DeleteButton";
import { useState, type FormEvent } from "react";
import { FileText, Plus, Download } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { useAuth } from "../app/AuthContext";
import { useResource } from "../lib/useResource";
import { accessToken, api, apiBase } from "../lib/api";
import { dateLabel, type Report, type Sprint } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
import { Badge, ErrorMessage, LoadingState } from "../components/Feedback";

export function ReportsPage() {
  const { project } = useWorkspace();
  const { user } = useAuth();
  const reports = useResource<Report[]>(
    project ? `/reports?project_id=${project.id}` : null,
    [],
  );
  const sprints = useResource<Sprint[]>(
    project ? `/sprints?project_id=${project.id}` : null,
    [],
  );
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const sprint = new FormData(event.currentTarget).get("sprint_id");
    try {
      await api(`/reports/sprint/${sprint}`, { method: "POST" });
      reports.refresh();
      setAdding(false);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download(report: Report) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `${apiBase}/api/v1/reports/${report.id}/download`,
        { headers: { Authorization: `Bearer ${accessToken()}` } },
      );
      if (!response.ok)
        throw new Error(
          "Rapor indirilemedi. Oturumunuzu ve bağlantınızı kontrol edin.",
        );
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `scopeguard-${report.id}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader
        title="Raporlar"
        description="Sprint sonuçlarını, kalite ve güvenlik bulgularını paylaşılabilir PDF raporlarına dönüştürün."
        actions={
          user?.role !== "developer" && (
            <button
              className="button button-primary"
              disabled={!project || !sprints.data.length}
              onClick={() => {
                setError(null);
                setAdding(true);
              }}
            >
              <Plus size={17} />
              Rapor oluştur
            </button>
          )
        }
      />
      <ErrorMessage
        message={adding ? null : error || reports.error || sprints.error}
      />
      <section className="panel">
        {reports.loading ? (
          <LoadingState />
        ) : reports.data.length ? (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rapor</th>
                  <th>Sprint uyumu</th>
                  <th>Güvenlik</th>
                  <th>Oluşturulma</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {reports.data.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <span className="table-title">{report.name}</span>
                      <small>PDF · Oluşturulduğu andaki veriler</small>
                    </td>
                    <td>
                      <Badge tone="blue">
                        {report.snapshot.analysis.score ?? "—"} / 100
                      </Badge>
                    </td>
                    <td>{report.snapshot.security_score ?? "Analiz yok"}</td>
                    <td>{dateLabel(report.created_at)}</td>
                    <td>
                      <button
                        className="button button-secondary"
                        disabled={busy}
                        onClick={() => {
                          void download(report);
                        }}
                      >
                        <Download size={15} />
                        İndir
                      </button>
                      <DeleteButton
                        resource="reports"
                        name={report.name}
                        id={report.id}
                        disabled={busy}
                        onDeleted={reports.refresh}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={FileText}
            title="Henüz rapor oluşturulmadı"
            description="Görevleri bulunan bir sprint seçerek backend'de PDF raporu oluşturabilirsiniz. Raporlar burada saklanır."
          />
        )}
      </section>
      {!sprints.data.length && (
        <p className="form-note section-gap">
          Rapor oluşturmak için önce bir sprint tanımlayın ve sprint'e görev
          ekleyin.
        </p>
      )}
      {adding && (
        <Modal
          title="Sprint raporu oluştur"
          onClose={() => {
            if (!busy) setAdding(false);
          }}
        >
          <form className="dialog-form" onSubmit={create}>
            <ErrorMessage message={error} />
            <label>
              Sprint
              <select name="sprint_id" required>
                {sprints.data.map((sprint) => (
                  <option key={sprint.id} value={sprint.id}>
                    {sprint.name}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Rapor; sprint uyumu, görev istatistikleri, güvenlik ve kalite
              bulgularıyla önerileri içerecek.
            </p>
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => setAdding(false)}
              >
                Vazgeç
              </button>
              <button className="button button-primary" disabled={busy}>
                {busy ? "Oluşturuluyor…" : "PDF oluştur"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
