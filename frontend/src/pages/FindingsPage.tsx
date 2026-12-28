import { Pagination, usePagination } from "../components/Pagination";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ShieldAlert, Search, FileCode2, ShieldCheck } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { useResource } from "../lib/useResource";
import { api } from "../lib/api";
import type { Finding, Repository } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Modal } from "../components/Modal";
import { EmptyState } from "../components/EmptyState";
import { Badge, ErrorMessage, LoadingState } from "../components/Feedback";

export const severityLabels: Record<string, string> = {
  critical: "Kritik",
  high: "Yüksek",
  medium: "Orta",
  low: "Düşük",
  info: "Bilgi",
};
export const categoryLabels: Record<string, string> = {
  security: "Güvenlik",
  maintainability: "Bakım",
  performance: "Performans",
  "bug-risk": "Hata riski",
  "code-smell": "Kod kokusu",
};
export const findingStatuses: Record<string, string> = {
  open: "Açık",
  accepted: "Kabul edildi",
  resolved: "Çözüldü",
  false_positive: "Yanlış pozitif",
};
export function severityTone(severity: string) {
  return ["critical", "high"].includes(severity)
    ? "red"
    : severity === "medium"
      ? "amber"
      : severity === "low"
        ? "blue"
        : "neutral";
}
type Detail = {
  finding: Finding;
  recommendation: {
    explanation: string;
    corrected_code: string;
    provider: string;
    ai_generated: boolean;
  } | null;
};

function FindingDialog({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const detail = useResource<Detail | null>(`/findings/${id}`, null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function change(status: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/findings/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      detail.refresh();
      onChanged();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const finding = detail.data?.finding;
  return (
    <Modal title="Bulgu ayrıntıları" onClose={onClose}>
      <div className="dialog-form">
        <ErrorMessage message={error || detail.error} />
        {finding ? (
          <>
            <div className="badge-row">
              <Badge tone={severityTone(finding.severity)}>
                {severityLabels[finding.severity]}
              </Badge>
              <Badge>{categoryLabels[finding.category]}</Badge>
              <Badge tone="blue">
                {finding.source === "static"
                  ? "Statik analiz"
                  : `AI · ${finding.source}`}
              </Badge>
            </div>
            <h3 className="finding-title">{finding.title}</h3>
            <p className="finding-location">
              <FileCode2 size={16} />
              {finding.file_path}:{finding.line_number}
            </p>
            <section>
              <h4>Açıklama</h4>
              <p>{finding.description}</p>
            </section>
            <section>
              <h4>Önerilen düzeltme</h4>
              <p>{finding.recommendation}</p>
            </section>
            {detail.data?.recommendation && (
              <section>
                <h4>
                  {detail.data.recommendation.ai_generated
                    ? "AI açıklaması"
                    : "İnceleme notu"}
                </h4>
                <p>{detail.data.recommendation.explanation}</p>
                {detail.data.recommendation.corrected_code && (
                  <pre className="code-block">
                    {detail.data.recommendation.corrected_code}
                  </pre>
                )}
              </section>
            )}
            <label>
              Bulgu durumu
              <select
                value={finding.status}
                disabled={busy}
                onChange={(event) => {
                  void change(event.target.value);
                }}
              >
                {Object.entries(findingStatuses).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <LoadingState />
        )}
      </div>
    </Modal>
  );
}

export function FindingsPage() {
  const { project } = useWorkspace();
  const [severity, setSeverity] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [repo, setRepo] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const params = new URLSearchParams({ project_id: project?.id || "" });
  if (severity) params.set("severity", severity);
  if (category) params.set("category", category);
  if (status) params.set("status", status);
  if (repo) params.set("repository_id", repo);
  const findings = useResource<Finding[]>(
    project ? `/findings?${params}` : null,
    [],
  );
  const repos = useResource<Repository[]>(
    project ? `/repositories?project_id=${project.id}` : null,
    [],
  );
  const rows = findings.data.filter((f) =>
    (f.title + f.file_path).toLowerCase().includes(query.toLowerCase()),
  );
  const pagination = usePagination(
    rows,
    JSON.stringify([query, severity, category, status, repo]),
  );
  return (
    <>
      <PageHeader
        title="Bulgular"
        description="Güvenlik risklerini ve kalite önerilerini inceleyin, sonuçları doğrulayın."
        actions={
          <Link to="/depolar" className="button button-secondary">
            <ShieldCheck size={16} />
            Depoyu analiz et
          </Link>
        }
      />
      <ErrorMessage message={findings.error || repos.error} />
      <div className="filter-row">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Bulgu ara"
            placeholder="Bulgu başlığı veya dosya ara…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Önem seviyesi"
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="">Tüm önem seviyeleri</option>
          {Object.entries(severityLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Bulgu kategorisi"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Tüm kategoriler</option>
          {Object.entries(categoryLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Bulgu durumu"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Tüm durumlar</option>
          {Object.entries(findingStatuses).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Bulgu deposu"
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
        >
          <option value="">Tüm depolar</option>
          {repos.data.map((repo) => (
            <option key={repo.id} value={repo.id}>
              {repo.repo_name}
            </option>
          ))}
        </select>
      </div>
      <section className="panel">
        {findings.loading ? (
          <LoadingState />
        ) : rows.length ? (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Bulgu</th>
                  <th>Önem</th>
                  <th>Kategori</th>
                  <th>Durum</th>
                </tr>
              </thead>
              <tbody>
                {pagination.items.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <button
                        className="table-title"
                        onClick={() => setSelected(f.id)}
                      >
                        {f.title}
                      </button>
                      <small>
                        {f.file_path}:{f.line_number}
                      </small>
                    </td>
                    <td>
                      <Badge tone={severityTone(f.severity)}>
                        {severityLabels[f.severity]}
                      </Badge>
                    </td>
                    <td>{categoryLabels[f.category]}</td>
                    <td>
                      <Badge
                        tone={f.status === "resolved" ? "green" : "neutral"}
                      >
                        {findingStatuses[f.status]}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={ShieldAlert}
            title="Bu görünümde bulgu yok"
            description="Bir depo analizi başlatın veya filtreleri değiştirerek diğer bulguları görüntüleyin."
          />
        )}
        {!findings.loading && <Pagination {...pagination} />}
      </section>
      {selected && (
        <FindingDialog
          id={selected}
          onClose={() => setSelected(null)}
          onChanged={findings.refresh}
        />
      )}
    </>
  );
}
