import { Link, useParams } from "react-router-dom";
import {
  Activity,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  RefreshCw,
  ScanLine,
  ShieldAlert,
} from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { Badge, ErrorMessage, LoadingState } from "../components/Feedback";
import { EmptyState } from "../components/EmptyState";
import { useResource } from "../lib/useResource";
import { useJob } from "../lib/useJob";
import {
  dateLabel,
  type Finding,
  type Job,
  type Repository,
} from "../lib/types";

type Detail = {
  repository: Repository;
  commit_count: number;
  pr_count: number;
  findings: Finding[];
  jobs: Job[];
  commits: {
    sha: string;
    message: string;
    author: string;
    timestamp: string;
  }[];
};
const jobLabels: Record<string, string> = {
  pending: "Sırada",
  running: "Çalışıyor",
  completed: "Tamamlandı",
  failed: "Başarısız",
};

export function RepositoryDetailPage() {
  const { id } = useParams();
  const resource = useResource<Detail | null>(`/repositories/${id}`, null);
  const work = useJob(
    resource.refresh,
    resource.data?.jobs.find((job) =>
      ["pending", "running"].includes(job.status),
    ),
  );
  const detail = resource.data;
  if (!detail)
    return (
      <>
        <ErrorMessage message={resource.error} />
        {resource.loading && <LoadingState />}
      </>
    );
  const provider =
    detail.repository.provider === "gitlab" ? "GitLab" : "GitHub";
  const latestAnalysis = detail.jobs.find(
    (job) => job.kind === "analyze" && job.status === "completed",
  );
  return (
    <>
      <PageHeader
        title={detail.repository.repo_name}
        description={`${detail.repository.owner}/${detail.repository.repo_name} · ${provider}`}
        actions={
          <>
            <button
              className="button button-secondary"
              disabled={work.busy}
              onClick={() => {
                void work.run(`/repositories/${id}/sync`);
              }}
            >
              <RefreshCw size={16} />
              {work.busy && work.job?.kind === "sync"
                ? "Eşitleniyor…"
                : "Senkronize et"}
            </button>
            <button
              className="button button-primary"
              disabled={work.busy}
              onClick={() => {
                void work.run(`/repositories/${id}/analyze`);
              }}
            >
              <ScanLine size={16} />
              {work.busy && work.job?.kind === "analyze"
                ? "İnceleniyor…"
                : "Analiz başlat"}
            </button>
          </>
        }
      />
      <ErrorMessage message={resource.error || work.error} />
      {work.busy && (
        <div className="job-notice" role="status">
          <Activity size={18} className="spin" />
          İşlem arka planda çalışıyor. Sonuçlar otomatik güncellenecek.
        </div>
      )}
      <div className="metrics-grid detail-metrics">
        {[
          ["Dal", detail.repository.default_branch, GitBranch],
          ["Commit", detail.commit_count, GitCommitHorizontal],
          ["Pull Request", detail.pr_count, GitPullRequest],
          ["Bulgular", detail.findings.length, ShieldAlert],
        ].map(([label, value, Icon]) => {
          const I = Icon as typeof GitBranch;
          return (
            <article className="metric-card" key={String(label)}>
              <span className="metric-heading">
                {String(label)}
                <I size={18} />
              </span>
              <strong>{String(value)}</strong>
            </article>
          );
        })}
      </div>
      <div className="details-grid">
        <section className="panel">
          <div className="panel-heading">
            <h2>Analiz geçmişi</h2>
            <span className="subtle-label">
              Son eşitleme: {dateLabel(detail.repository.last_synced_at)}
            </span>
          </div>
          {detail.jobs.length ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>İşlem</th>
                    <th>Durum</th>
                    <th>Tarih</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.jobs.map((job) => (
                    <tr key={job.id}>
                      <td>
                        {job.kind === "sync"
                          ? `${provider} senkronizasyonu`
                          : "Kod analizi"}
                        {job.result?.summary && (
                          <small>{job.result.summary}</small>
                        )}
                        {job.error && (
                          <small className="danger">{job.error}</small>
                        )}
                      </td>
                      <td>
                        <Badge
                          tone={
                            job.status === "completed"
                              ? "green"
                              : job.status === "failed"
                                ? "red"
                                : "blue"
                          }
                        >
                          {jobLabels[job.status]}
                        </Badge>
                      </td>
                      <td>{dateLabel(job.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={ScanLine}
              title="Henüz analiz yapılmadı"
              description="Senkronizasyon ve analiz işlemleri burada tarihçesiyle tutulur."
            />
          )}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>Depo görünümü</h2>
          </div>
          <div className="detail-body">
            <h3>{provider}</h3>
            <a
              className="text-link"
              target="_blank"
              rel="noreferrer"
              href={`https://${provider.toLowerCase()}.com/${detail.repository.owner}/${detail.repository.repo_name}`}
            >
              {provider}'da görüntüle
            </a>
            <h3>Son kod analizi</h3>
            {latestAnalysis?.result?.warnings?.map((warning) => (
              <p className="form-note" key={warning}>
                {warning}
              </p>
            ))}
            <p>
              Diller:{" "}
              {detail.jobs
                .find(
                  (job) => job.kind === "sync" && job.status === "completed",
                )
                ?.result?.languages?.join(", ") || "Henüz belirlenmedi"}
            </p>
            <p>
              {latestAnalysis
                ? latestAnalysis.result?.summary
                : "Henüz kod analizi yok."}
            </p>
            {latestAnalysis?.result?.scanned_files !== undefined && (
              <p>
                İncelenen dosya: {latestAnalysis.result.scanned_files} /{" "}
                {latestAnalysis.result.eligible_files}
              </p>
            )}
            <Link to="/bulgular" className="button button-secondary">
              Bulguları görüntüle
            </Link>
          </div>
        </section>
      </div>
      <section className="panel section-gap">
        <div className="panel-heading">
          <h2>Son commit'ler</h2>
          <span className="subtle-label">Senkronize edilen kayıtlar</span>
        </div>
        {detail.commits.length ? (
          <table className="data-table">
            <tbody>
              {detail.commits.map((commit) => (
                <tr key={commit.sha}>
                  <td>
                    <code>{commit.sha.slice(0, 8)}</code>
                  </td>
                  <td>
                    {commit.message}
                    <small>{commit.author}</small>
                  </td>
                  <td>{dateLabel(commit.timestamp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState
            icon={FolderGit2}
            title="Henüz commit verisi yok"
            description={`${provider} ile senkronize ederek son değişiklikleri getirin.`}
          />
        )}
      </section>
    </>
  );
}
