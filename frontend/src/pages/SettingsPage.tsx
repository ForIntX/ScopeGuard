import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  FileText,
  Github,
  Gitlab,
  ListTodo,
  Webhook,
  UserMinus,
  RefreshCw,
  Save,
  Users,
  ShieldCheck,
  KeyRound,
} from "lucide-react";
import { useAuth } from "../app/AuthContext";
import { useWorkspace } from "../app/WorkspaceContext";
import { useResource } from "../lib/useResource";
import type { useConnection } from "../lib/useConnection";
import { api, apiBase } from "../lib/api";
import { roleLabels, type User } from "../lib/types";
import { PageHeader } from "../components/PageHeader";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { ErrorMessage, Badge } from "../components/Feedback";

type Integration = {
  github_configured: boolean;
  gitlab_configured?: boolean;
  jira_configured?: boolean;
  jira_project_key?: string | null;
  jira_base_url?: string | null;
  webhook_configured?: boolean;
  llm_provider: string;
  gemini_configured: boolean;
  openai_configured: boolean;
  ollama_configured?: boolean;
  local_llm_enabled?: boolean;
  local_llm_provider?: "ollama" | "local";
  local_llm_base_url?: string;
  local_llm_model?: string;
};

const localDefaults = {
  ollama: "http://127.0.0.1:11434",
  local: "http://127.0.0.1:8080/v1",
};

type Discovery = {
  reachable: boolean;
  models: string[];
  model_available: boolean;
  error?: string;
};

function LocalLLMForm({
  projectId,
  config,
  refresh,
}: {
  projectId: string;
  config: Integration;
  refresh: () => void;
}) {
  const [enabled, setEnabled] = useState(Boolean(config.local_llm_enabled));
  const [provider, setProvider] = useState(
    config.local_llm_provider || "ollama",
  );
  const [address, setAddress] = useState(
    config.local_llm_base_url || localDefaults[provider],
  );
  const [model, setModel] = useState(
    config.local_llm_model || "qwen2.5-coder:3b",
  );
  const [models, setModels] = useState<string[] | null>(null);
  const [pending, setPending] = useState<"test" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const busy = pending !== null;

  function changed(resetModels = false) {
    setError(null);
    setSaved(false);
    if (resetModels) setModels(null);
  }

  async function submit(test: boolean, nextEnabled = enabled) {
    changed(test);
    setPending(test ? "test" : "save");
    const fields = {
      project_id: projectId,
      provider,
      base_url: address.trim(),
      model: model.trim(),
    };
    try {
      if (test) {
        const result = await api<Discovery>("/integrations/llm/test", {
          method: "POST",
          body: JSON.stringify(fields),
        });
        if (result.reachable) setModels(result.models);
        else setError(result.error || "Yerel LLM sunucusuna ulaşılamadı.");
      } else {
        const result = await api<Partial<Integration>>("/integrations/llm", {
          method: "POST",
          body: JSON.stringify({ ...fields, enabled: nextEnabled }),
        });
        setEnabled(nextEnabled);
        setAddress(result.local_llm_base_url || fields.base_url);
        setModel(result.local_llm_model || fields.model);
        setSaved(true);
        refresh();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(null);
    }
  }

  return (
    <form
      className="settings-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <label style={{ flexDirection: "row", alignItems: "center" }}>
        <input
          type="checkbox"
          style={{ width: "auto" }}
          checked={enabled}
          disabled={busy}
          onChange={(event) => void submit(false, event.target.checked)}
        />
        Yerel LLM'i etkinleştir
      </label>
      <label>
        Sağlayıcı
        <select
          name="provider"
          value={provider}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value as keyof typeof localDefaults;
            if (address === localDefaults[provider])
              setAddress(localDefaults[next]);
            setProvider(next);
            changed(true);
          }}
        >
          <option value="ollama">Ollama</option>
          <option value="local">OpenAI uyumlu yerel sunucu</option>
        </select>
      </label>
      <label>
        Sunucu adresi
        <input
          name="base_url"
          type="url"
          required
          maxLength={500}
          value={address}
          disabled={busy}
          onChange={(event) => {
            setAddress(event.target.value);
            changed(true);
          }}
        />
      </label>
      <label>
        Model adı
        <input
          name="model"
          required
          maxLength={200}
          value={model}
          disabled={busy}
          onChange={(event) => {
            setModel(event.target.value);
            changed();
          }}
        />
      </label>
      <div className="page-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={busy || !address.trim()}
          onClick={() => void submit(true)}
        >
          <RefreshCw size={15} />
          {pending === "test" ? "Test ediliyor…" : "Bağlantıyı test et"}
        </button>
        <button
          className="button button-primary"
          disabled={busy || !model.trim()}
        >
          <Save size={15} />
          {pending === "save" ? "Kaydediliyor…" : "Kaydet"}
        </button>
      </div>
      <ErrorMessage message={error} />
      {saved && <p role="status">Yerel LLM ayarları kaydedildi.</p>}
      {models && (
        <>
          <p role="status">
            Sunucuya bağlanıldı · {models.length} model bulundu
          </p>
          {model.trim() && !models.includes(model.trim()) && (
            <p className="form-note">Girilen model listede bulunamadı.</p>
          )}
          <div className="badge-row">
            {models.map((name, index) => (
              <button
                key={index}
                type="button"
                className="button button-secondary"
                disabled={busy}
                aria-pressed={name === model}
                onClick={() => {
                  setModel(name);
                  changed();
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </>
      )}
    </form>
  );
}

export function SettingsPage() {
  const { state, refresh } =
    useOutletContext<ReturnType<typeof useConnection>>();
  const auth = useAuth();
  const { project, reload } = useWorkspace();
  const admin = auth.user?.role === "admin";
  const manage = admin || auth.user?.role === "manager";
  const integrations = useResource<Integration | null>(
    project ? `/integrations?project_id=${project.id}` : null,
    null,
  );
  const users = useResource<User[]>(
    auth.user?.role === "admin" ? "/users" : null,
    [],
  );
  const members = useResource<User[]>(
    project ? `/projects/${project.id}/members` : null,
    [],
  );
  const webhookBase = `${apiBase || window.location.origin}/api/v1/webhooks`;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState("");
  async function action(callback: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    setSuccess("");
    try {
      await callback();
      integrations.refresh();
      users.refresh();
      members.refresh();
      setSuccess(message);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function saveIntegration(
    event: FormEvent<HTMLFormElement>,
    provider: string,
    label: string,
  ) {
    event.preventDefault();
    if (!project) return;
    const form = event.currentTarget;
    const body = JSON.stringify({
      ...Object.fromEntries(new FormData(form)),
      project_id: project.id,
    });
    void action(async () => {
      await api(`/integrations/${provider}`, { method: "POST", body });
      form.reset();
    }, `${label} ayarları şifrelenerek kaydedildi.`);
  }

  function controls(provider: string, label: string, configured?: boolean) {
    const token = provider === "github" || provider === "gitlab";
    return (
      <div className="page-actions">
        <button className="button button-primary" disabled={busy}>
          <Save size={15} />
          {token ? "Tokenı kaydet" : "Kaydet"}
        </button>
        {configured && project && (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() =>
              void action(
                () =>
                  api(`/integrations/${provider}?project_id=${project.id}`, {
                    method: "DELETE",
                  }),
                `${label} ayarları kaldırıldı.`,
              )
            }
          >
            {token ? "Tokenı kaldır" : "Bağlantıyı kaldır"}
          </button>
        )}
      </div>
    );
  }
  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = new FormData(event.currentTarget).get("user_id");
    void action(
      () =>
        api(`/projects/${project!.id}/members`, {
          method: "POST",
          body: JSON.stringify({ user_id: id }),
        }),
      "Kullanıcı projeye eklendi.",
    );
  }
  return (
    <>
      <PageHeader
        title="Ayarlar"
        description="Entegrasyonları, kullanıcı rollerini ve proje erişimini yönetin."
      />
      <ErrorMessage
        message={error || integrations.error || users.error || members.error}
      />
      {success && (
        <div className="success-message" role="status">
          {success}
        </div>
      )}
      <section className="panel settings-panel">
        <div className="panel-heading">
          <div>
            <RefreshCw size={18} />
            <h2>Sistem bağlantısı</h2>
          </div>
        </div>
        <div className="settings-content">
          <div>
            <h3>ScopeGuard API</h3>
            <p>Uygulama ve veritabanı bağlantısı.</p>
          </div>
          <ConnectionBadge state={state} />
          <button
            className="button button-secondary"
            disabled={state === "checking"}
            onClick={() => {
              void refresh();
            }}
          >
            Bağlantıyı kontrol et
          </button>
        </div>
      </section>
      {(["github", "gitlab"] as const).map((provider) => {
        const label = provider === "gitlab" ? "GitLab" : "GitHub";
        const Icon = provider === "gitlab" ? Gitlab : Github;
        const configured = integrations.data?.[`${provider}_configured`];
        return (
          <section className="panel settings-panel" key={provider}>
            <div className="panel-heading">
              <div>
                <Icon size={18} />
                <h2>{label} entegrasyonu</h2>
              </div>
              <Badge tone={configured ? "green" : "neutral"}>
                {configured ? "Token kayıtlı" : "Public depolar kullanılabilir"}
              </Badge>
            </div>
            <div className="detail-body">
              <p>
                {project
                  ? `${project.name} için herkese açık ${label} depolarını token olmadan okuyabilirsiniz.`
                  : "Önce bir proje oluşturun veya seçin."}
              </p>
              {admin && project && (
                <form
                  key={project.id}
                  className="settings-form"
                  onSubmit={(event) => saveIntegration(event, provider, label)}
                >
                  <label>
                    {label} erişim tokenı
                    <input
                      type="password"
                      name="token"
                      autoComplete="off"
                      placeholder="Yeni tokenı girin; kayıtlı değer gösterilmez"
                      maxLength={1000}
                      required
                    />
                  </label>
                  {controls(provider, label, configured)}
                </form>
              )}
              <p className="form-note">
                <KeyRound size={14} />
                Token şifreli saklanır. Yalnızca gerekli depolara okuma erişimi
                verin.
              </p>
            </div>
          </section>
        );
      })}
      <section className="panel settings-panel">
        <div className="panel-heading">
          <div>
            <ListTodo size={18} />
            <h2>Jira entegrasyonu</h2>
          </div>
          <Badge
            tone={integrations.data?.jira_configured ? "green" : "neutral"}
          >
            {integrations.data?.jira_configured
              ? "Yapılandırıldı"
              : "Yapılandırılmadı"}
          </Badge>
        </div>
        <div className="detail-body">
          <p>
            {integrations.data?.jira_base_url
              ? `${integrations.data.jira_base_url} · ${integrations.data.jira_project_key}`
              : "Jira görevlerini Issues sayfasına aktarın. Sprint atamaları eşitleme sırasında korunur."}
          </p>
          {admin && project && (
            <form
              key={project.id}
              className="settings-form"
              onSubmit={(event) => saveIntegration(event, "jira", "Jira")}
            >
              <label>
                Jira adresi
                <input
                  name="base_url"
                  type="url"
                  required
                  pattern="https?://.+"
                  placeholder="https://ekip.atlassian.net"
                />
              </label>
              <label>
                Jira e-posta adresi
                <input name="email" type="email" required autoComplete="off" />
              </label>
              <label>
                Jira API tokenı
                <input
                  name="api_token"
                  type="password"
                  autoComplete="off"
                  required
                  maxLength={1000}
                />
              </label>
              <label>
                Proje anahtarı
                <input
                  name="project_key"
                  required
                  pattern="[A-Za-z][A-Za-z0-9_]{0,29}"
                  placeholder="PROJ"
                />
              </label>
              {controls("jira", "Jira", integrations.data?.jira_configured)}
            </form>
          )}
          {project && manage && integrations.data?.jira_configured && (
            <button
              className="button button-secondary section-gap"
              disabled={busy}
              onClick={() =>
                void action(
                  () =>
                    api(`/integrations/jira/sync?project_id=${project.id}`, {
                      method: "POST",
                    }),
                  "Jira görevleri eşitlendi.",
                )
              }
            >
              <RefreshCw size={15} />
              Jira görevlerini eşitle
            </button>
          )}
        </div>
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading">
          <div>
            <Webhook size={18} />
            <h2>Webhook entegrasyonu</h2>
          </div>
          <Badge
            tone={integrations.data?.webhook_configured ? "green" : "neutral"}
          >
            {integrations.data?.webhook_configured
              ? "Anahtar kayıtlı"
              : "Yapılandırılmadı"}
          </Badge>
        </div>
        <div className="detail-body">
          {project ? (
            <>
              <p>
                Otomatik eşitleme için depo ayarlarına ilgili adresi ve aynı
                gizli anahtarı ekleyin.
              </p>
              <div className="settings-form">
                <label>
                  GitHub webhook adresi
                  <input
                    readOnly
                    value={`${webhookBase}/github/${project.id}`}
                  />
                </label>
                <label>
                  GitLab webhook adresi
                  <input
                    readOnly
                    value={`${webhookBase}/gitlab/${project.id}`}
                  />
                </label>
              </div>
              {admin && (
                <form
                  key={project.id}
                  className="settings-form"
                  onSubmit={(event) =>
                    saveIntegration(event, "webhook", "Webhook")
                  }
                >
                  <label>
                    Webhook gizli anahtarı
                    <input
                      name="secret"
                      type="password"
                      required
                      minLength={16}
                      maxLength={500}
                      autoComplete="off"
                    />
                  </label>
                  {controls(
                    "webhook",
                    "Webhook",
                    integrations.data?.webhook_configured,
                  )}
                </form>
              )}
            </>
          ) : (
            <p>Önce bir proje oluşturun veya seçin.</p>
          )}
        </div>
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading">
          <div>
            <ShieldCheck size={18} />
            <h2>Analiz sağlayıcısı</h2>
          </div>
          <Badge tone="blue">{integrations.data?.llm_provider || "mock"}</Badge>
        </div>
        <div className="detail-body">
          <p>
            {integrations.data?.llm_provider === "mock"
              ? "Mock modunda dış LLM çağrısı yapılmaz. Kod bulguları statik kurallardan; sprint semantik uyumu deterministik kelime karşılaştırmasından üretilir."
              : "LLM, maskelenmiş kod parçalarını ve sprint analizi için hedef, görev ve çıktı metinlerini değerlendirir. Geçersiz yanıtta statik bulgular ve deterministik sprint skoru korunur."}
          </p>
          <div className="badge-row">
            {integrations.data?.local_llm_enabled && (
              <Badge tone="green">Yerel LLM açık</Badge>
            )}
            <Badge
              tone={integrations.data?.gemini_configured ? "green" : "neutral"}
            >
              Gemini:{" "}
              {integrations.data?.gemini_configured
                ? "Yapılandırıldı"
                : "Anahtar yok"}
            </Badge>
            <Badge
              tone={integrations.data?.openai_configured ? "green" : "neutral"}
            >
              OpenAI uyumlu / Yerel:{" "}
              {integrations.data?.openai_configured
                ? "Yapılandırıldı"
                : "Hazır değil"}
            </Badge>
            <Badge
              tone={integrations.data?.ollama_configured ? "green" : "neutral"}
            >
              Ollama:{" "}
              {integrations.data?.ollama_configured
                ? "Yapılandırıldı"
                : "Hazır değil"}
            </Badge>
          </div>
          <p className="form-note">
            Yerel LLM kapalıyken sunucunun varsayılan ayarları kullanılır.
            Değişiklikler bu projenin bir sonraki analizinde geçerli olur.
          </p>
          {admin && project && integrations.data && (
            <LocalLLMForm
              key={project.id}
              projectId={project.id}
              config={integrations.data}
              refresh={integrations.refresh}
            />
          )}
        </div>
      </section>
      {auth.user?.role === "admin" && (
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div>
              <Users size={18} />
              <h2>Kullanıcılar ve roller</h2>
            </div>
            <span className="count-badge">{users.data.length}</span>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Kullanıcı</th>
                  <th>E-posta</th>
                  <th>Rol</th>
                </tr>
              </thead>
              <tbody>
                {users.data.map((user) => (
                  <tr key={user.id}>
                    <td>{user.name}</td>
                    <td>{user.email}</td>
                    <td>
                      <select
                        aria-label={`${user.name} rolü`}
                        value={user.role}
                        disabled={busy}
                        onChange={(e) => {
                          void action(async () => {
                            await api(`/users/${user.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ role: e.target.value }),
                            });
                            if (user.id === auth.user?.id) await auth.refresh();
                          }, "Kullanıcı rolü güncellendi.");
                        }}
                      >
                        {Object.entries(roleLabels).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {project && (
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div>
              <Users size={18} />
              <h2>Proje üyeleri</h2>
            </div>
            <span className="count-badge">{members.data.length}</span>
          </div>
          <div className="detail-body">
            {members.data.map((member) => (
              <div key={member.id} className="summary-line">
                <span>
                  {member.name} · {member.email}
                </span>
                <div className="page-actions">
                  <Badge>{roleLabels[member.role]}</Badge>
                  {manage && (
                    <button
                      className="icon-button danger"
                      disabled={busy}
                      aria-label={`${member.name} üyeliğini kaldır`}
                      onClick={() =>
                        void action(async () => {
                          await api(
                            `/projects/${project.id}/members/${member.id}`,
                            { method: "DELETE" },
                          );
                          if (member.id === auth.user?.id) reload();
                        }, "Üye projeden çıkarıldı.")
                      }
                    >
                      <UserMinus size={16} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {auth.user?.role === "admin" && (
              <form className="member-form" onSubmit={assign}>
                <label>
                  Kullanıcı ekle
                  <select name="user_id" required defaultValue="">
                    <option value="" disabled>
                      Kullanıcı seçin
                    </option>
                    {users.data
                      .filter(
                        (user) =>
                          !members.data.some((member) => member.id === user.id),
                      )
                      .map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name} · {user.email}
                        </option>
                      ))}
                  </select>
                </label>
                <button className="button button-secondary" disabled={busy}>
                  Projeye ekle
                </button>
              </form>
            )}
          </div>
        </section>
      )}
      <section className="panel settings-panel">
        <div className="panel-heading">
          <div>
            <FileText size={18} />
            <h2>API dokümantasyonu</h2>
          </div>
        </div>
        <div className="settings-content">
          <div>
            <h3>OpenAPI / Swagger</h3>
            <p>Çalışan API uçlarını ve doğrulama kurallarını inceleyin.</p>
          </div>
          <a
            className="button button-secondary"
            href={`${apiBase}/docs`}
            target="_blank"
            rel="noreferrer"
          >
            Dokümantasyonu aç
          </a>
        </div>
      </section>
    </>
  );
}
