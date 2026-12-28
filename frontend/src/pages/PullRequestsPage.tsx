import { Pagination, usePagination } from "../components/Pagination";
import { useState } from "react";
import { GitPullRequest, Search, ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useWorkspace } from "../app/WorkspaceContext";
import { useResource } from "../lib/useResource";
import { dateLabel, type PullRequest, type Repository } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { Badge, ErrorMessage, LoadingState } from "../components/Feedback";
import { EmptyState } from "../components/EmptyState";
import { Modal } from "../components/Modal";

export function PullRequestsPage() {
  const { project } = useWorkspace();
  const prs = useResource<PullRequest[]>(
    project ? `/pull-requests?project_id=${project.id}` : null,
    [],
  );
  const repos = useResource<Repository[]>(
    project ? `/repositories?project_id=${project.id}` : null,
    [],
  );
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [repoId, setRepoId] = useState("");
  const [selected, setSelected] = useState<PullRequest | null>(null);
  const filtered = prs.data.filter(
    (pr) =>
      (!status || pr.status === status) &&
      (!repoId || pr.repository_id === repoId) &&
      (pr.title + pr.author + pr.external_id)
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const statusLabels: Record<string, string> = {
    open: "Açık",
    merged: "Birleştirildi",
    closed: "Kapalı",
  };
  const pagination = usePagination(
    filtered,
    JSON.stringify([query, status, repoId]),
  );
  return (
    <>
      <PageHeader
        title="Pull Request’ler"
        description="Kod değişikliklerini, yazarlarını ve inceleme durumlarını birlikte takip edin."
        actions={
          <Link to="/depolar" className="button button-secondary">
            Depoları senkronize et
          </Link>
        }
      />
      <ErrorMessage message={prs.error || repos.error} />
      <div className="filter-row">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="PR ara"
            placeholder="Başlık, numara veya yazar ara…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="PR durumu"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Tüm durumlar</option>
          <option value="open">Açık</option>
          <option value="merged">Birleştirildi</option>
          <option value="closed">Kapalı</option>
        </select>
        <select
          aria-label="PR deposu"
          value={repoId}
          onChange={(e) => setRepoId(e.target.value)}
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
        {prs.loading ? (
          <LoadingState />
        ) : filtered.length ? (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Pull Request</th>
                  <th>Depo</th>
                  <th>Durum</th>
                  <th>Tarih</th>
                </tr>
              </thead>
              <tbody>
                {pagination.items.map((pr) => (
                  <tr key={pr.id}>
                    <td>
                      <button
                        className="table-title"
                        onClick={() => setSelected(pr)}
                      >
                        #{pr.external_id} {pr.title}
                      </button>
                      <small>{pr.author}</small>
                    </td>
                    <td>
                      {
                        repos.data.find((repo) => repo.id === pr.repository_id)
                          ?.repo_name
                      }
                    </td>
                    <td>
                      <Badge
                        tone={
                          pr.status === "merged"
                            ? "green"
                            : pr.status === "open"
                              ? "blue"
                              : "neutral"
                        }
                      >
                        {statusLabels[pr.status]}
                      </Badge>
                    </td>
                    <td>{dateLabel(pr.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={GitPullRequest}
            title={
              prs.data.length
                ? "Filtreye uygun PR yok"
                : "Henüz pull request yok"
            }
            description="GitHub veya GitLab depolarınızı senkronize ettiğinizde PR kayıtları burada listelenir."
          />
        )}
        {!prs.loading && <Pagination {...pagination} />}
      </section>
      {selected && (
        <Modal
          title={`PR #${selected.external_id}`}
          onClose={() => setSelected(null)}
        >
          <div className="dialog-form">
            <h3>{selected.title}</h3>
            <Badge tone="blue">{statusLabels[selected.status]}</Badge>
            <p className="multiline">
              {selected.description || "Açıklama eklenmemiş."}
            </p>
            <p>
              Yazar: {selected.author} · {dateLabel(selected.created_at)}
            </p>
            <a
              className="button button-secondary"
              href={selected.url}
              target="_blank"
              rel="noreferrer"
            >
              {repos.data.find((repo) => repo.id === selected.repository_id)
                ?.provider === "gitlab"
                ? "GitLab'da görüntüle"
                : "GitHub'da görüntüle"}{" "}
              <ArrowUpRight size={15} />
            </a>
          </div>
        </Modal>
      )}
    </>
  );
}
