import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Code2,
  FolderGit2,
  GitPullRequest,
  ListChecks,
  Plus,
  ScanLine,
  ShieldCheck,
  ShieldAlert,
  Target,
  Workflow,
} from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { MetricCard } from "../components/MetricCard";
import { SprintChart, type SprintPoint } from "../components/SprintChart";
import { ErrorMessage, Badge } from "../components/Feedback";
import { PageHeader } from "../components/PageHeader";
import { useWorkspace } from "../app/WorkspaceContext";
import { useResource } from "../lib/useResource";
import {
  dateLabel,
  type Repository,
  type Finding,
  type PullRequest,
} from "../lib/types";
import { severityLabels, severityTone } from "./FindingsPage";

type Dashboard = {
  security_score: number | null;
  quality_score: number | null;
  sprint_score: number | null;
  open_findings: number | null;
  repositories: Repository[];
  findings: Finding[];
  sprint_history: SprintPoint[];
};
const blank: Dashboard = {
  security_score: null,
  quality_score: null,
  sprint_score: null,
  open_findings: null,
  repositories: [],
  findings: [],
  sprint_history: [],
};

export function DashboardPage() {
  const { project, error: projectError } = useWorkspace();
  const resource = useResource<Dashboard>(
    project ? `/dashboard?project_id=${project.id}` : null,
    blank,
  );
  const prs = useResource<PullRequest[]>(
    project ? `/pull-requests?project_id=${project.id}` : null,
    [],
  );
  const data = resource.data;
  return (
    <>
      <PageHeader
        title="Genel bakış"
        description={
          project
            ? `${project.name} · Kod kalitesi, güvenlik ve sprint uyumu.`
            : "Kod kalitesi, güvenlik ve sprint uyumu. Hepsi bir arada."
        }
        actions={
          <Link
            to={project ? "/depolar" : "/projeler"}
            className="button button-primary"
          >
            <Plus size={17} />
            {project ? "Depoları yönet" : "Proje oluştur"}
          </Link>
        }
      />
      <ErrorMessage message={resource.error || projectError || prs.error} />
      {!project && (
        <section className="welcome-panel">
          <div className="welcome-copy">
            <span className="welcome-kicker">SCOPEGUARD’A HOŞ GELDİNİZ</span>
            <h2>İyi kod, net bir bakışla başlar.</h2>
            <p>
              Bir proje oluşturun, depolarınızı bağlayın ve
              <br />
              geliştirme sürecinizi görünür kılın.
            </p>
            <Link to="/projeler" className="welcome-link">
              Projeleri aç <ArrowRight size={17} />
            </Link>
          </div>
          <div className="welcome-illustration" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="illustration-node node-code">
              <Code2 size={24} />
            </div>
            <div className="illustration-node node-target">
              <Target size={24} />
            </div>
            <div className="illustration-shield">
              <ShieldCheck size={66} strokeWidth={1.15} />
            </div>
          </div>
        </section>
      )}
      <section className="metrics-grid" aria-label="Proje metrikleri">
        <MetricCard
          title="Güvenlik Skoru"
          icon={ShieldCheck}
          color="green"
          value={data.security_score}
          description={
            data.security_score == null
              ? "İlk analiz bekleniyor"
              : "Aktif güvenlik bulgularından"
          }
        />
        <MetricCard
          title="Kod Kalitesi"
          icon={Code2}
          color="blue"
          value={data.quality_score}
          description={
            data.quality_score == null
              ? "İlk analiz bekleniyor"
              : "Aktif kalite bulgularından"
          }
        />
        <MetricCard
          title="Sprint Uyumu"
          icon={Target}
          color="violet"
          value={data.sprint_score}
          description={
            data.sprint_score == null
              ? "Henüz sprint analizi yok"
              : "Son sprint analizinden"
          }
        />
        <MetricCard
          title="Açık Bulgular"
          icon={ShieldAlert}
          color="amber"
          value={data.open_findings}
          description={
            data.open_findings == null
              ? "Henüz bulgu analizi yok"
              : "İnceleme bekleyen bulgular"
          }
          score={false}
        />
      </section>
      <div className="dashboard-top-grid">
        <section className="panel repositories-panel">
          <div className="panel-heading">
            <div>
              <span className="section-icon">
                <FolderGit2 size={18} />
              </span>
              <h2>Depolarınız</h2>
              <span className="count-badge">{data.repositories.length}</span>
            </div>
            <Link to="/depolar" className="text-link">
              Tümünü gör <ArrowUpRight size={14} />
            </Link>
          </div>
          {data.repositories.length ? (
            <div className="dashboard-list">
              {data.repositories.slice(0, 4).map((repo) => (
                <Link
                  to={`/depolar/${repo.id}`}
                  className="dashboard-list-item"
                  key={repo.id}
                >
                  <span className="metric-icon blue">
                    <FolderGit2 size={19} />
                  </span>
                  <span>
                    <strong>{repo.repo_name}</strong>
                    <small>
                      {repo.owner} · {repo.default_branch}
                    </small>
                  </span>
                  <Badge tone={repo.last_synced_at ? "green" : "neutral"}>
                    {repo.last_synced_at ? "Senkronize" : "Yeni"}
                  </Badge>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={FolderGit2}
              title="Henüz bir depo bağlı değil"
              description="Kodunuzun güvenliğini ve kalitesini izlemek için bir depo ekleyin."
            >
              <Link to="/depolar" className="button button-secondary">
                <Plus size={15} />
                Depolara git
              </Link>
            </EmptyState>
          )}
          <div className="panel-footnote">
            GitHub entegrasyonu ile tek bir merkezden takip.
          </div>
        </section>
        <section className="panel sprint-panel">
          <div className="panel-heading">
            <div>
              <span className="section-icon">
                <ListChecks size={18} />
              </span>
              <h2>Sprint ilerlemesi</h2>
            </div>
            <Link to="/sprint-analizi" className="text-link">
              Sprintleri aç <ArrowRight size={14} />
            </Link>
          </div>
          <div className="chart-legend">
            <span>
              <i className="legend-planned" />
              Planlanan
            </span>
            <span>
              <i className="legend-completed" />
              Tamamlanan
            </span>
          </div>
          <SprintChart data={data.sprint_history} />
          <div className="sprint-footnote">
            <span>Son analizlerdeki görev tamamlama durumları.</span>
          </div>
        </section>
      </div>
      <div className="dashboard-bottom-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="section-icon">
                <GitPullRequest size={18} />
              </span>
              <h2>Son Pull Request’ler</h2>
            </div>
            <Link to="/pull-requestler" className="text-link">
              Tümünü gör <ArrowUpRight size={14} />
            </Link>
          </div>
          {prs.data.length ? (
            <div className="dashboard-list">
              {prs.data.slice(0, 4).map((pr) => (
                <Link
                  to="/pull-requestler"
                  className="dashboard-list-item"
                  key={pr.id}
                >
                  <GitPullRequest size={19} />
                  <span>
                    <strong>
                      #{pr.external_id} {pr.title}
                    </strong>
                    <small>
                      {pr.author} · {dateLabel(pr.created_at)}
                    </small>
                  </span>
                  <Badge tone={pr.status === "merged" ? "green" : "blue"}>
                    {pr.status === "merged"
                      ? "Birleştirildi"
                      : pr.status === "open"
                        ? "Açık"
                        : "Kapalı"}
                  </Badge>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={GitPullRequest}
              title="Henüz pull request yok"
              description="Depolarınızı senkronize ederek GitHub'daki son değişiklikleri getirin."
            />
          )}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="section-icon">
                <ScanLine size={18} />
              </span>
              <h2>Son bulgular</h2>
            </div>
            <Link to="/bulgular" className="text-link">
              Tümünü gör <ArrowUpRight size={14} />
            </Link>
          </div>
          {data.findings.length ? (
            <div className="dashboard-list">
              {data.findings.slice(0, 4).map((finding) => (
                <Link
                  to="/bulgular"
                  className="dashboard-list-item"
                  key={finding.id}
                >
                  <ShieldAlert size={19} />
                  <span>
                    <strong>{finding.title}</strong>
                    <small>
                      {finding.file_path}:{finding.line_number}
                    </small>
                  </span>
                  <Badge tone={severityTone(finding.severity)}>
                    {severityLabels[finding.severity]}
                  </Badge>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={ShieldCheck}
              title={
                data.open_findings === 0
                  ? "Açık bulgu yok"
                  : "İlk analizinize hazır"
              }
              description={
                data.open_findings === 0
                  ? "Son analizlerde inceleme bekleyen açık bulgu bulunmuyor."
                  : "Güvenlik riskleri ve iyileştirme önerileri analiz sonrasında burada görünecek."
              }
            />
          )}
        </section>
      </div>
      <section className="getting-started">
        <div className="getting-started-title">
          <Workflow size={20} />
          <div>
            <h2>Küçük bir adım, daha fazla görünürlük.</h2>
            <p>Proje → Depo → Analiz → Sprint → Rapor</p>
          </div>
        </div>
        <Link to="/raporlar" className="text-link">
          Sprint raporları <ArrowRight size={15} />
        </Link>
      </section>
    </>
  );
}
