import { useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";
import { Brand } from "../components/Brand";
import { ErrorMessage } from "../components/Feedback";
import { useAuth } from "../app/AuthContext";
import { useResource } from "../lib/useResource";
import { api } from "../lib/api";
import type { AuthResponse } from "../lib/types";

export function AuthPage() {
  const auth = useAuth();
  const location = useLocation();
  const status = useResource<{ setup_required: boolean } | null>(
    "/auth/status",
    null,
  );
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const register = signup || Boolean(status.data?.setup_required);
  if (auth.user) return <Navigate to={location.state?.from || "/"} replace />;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      auth.accept(
        await api<AuthResponse>(register ? "/auth/register" : "/auth/login", {
          method: "POST",
          body: JSON.stringify(data),
        }),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-shell">
      <section className="auth-story">
        <Brand />
        <div>
          <span className="welcome-kicker">
            GELİŞTİRME SÜRECİNİZE NET BİR BAKIŞ
          </span>
          <h1>
            Daha iyi kod.
            <br />
            Daha net hedefler.
          </h1>
          <p>
            Kod güvenliği, kalite ve sprint uyumunu tek bir çalışma alanında
            yönetin.
          </p>
          <span className="auth-feature">
            <ShieldCheck size={20} /> Açıklanabilir analiz. Ölçülebilir
            ilerleme.
          </span>
        </div>
        <small>ScopeGuard · Development Intelligence</small>
      </section>
      <section className="auth-content">
        <div className="auth-form">
          <span className="empty-icon">
            <LockKeyhole size={25} />
          </span>
          <h2>
            {register ? "Çalışma alanınızı başlatın" : "Tekrar hoş geldiniz"}
          </h2>
          <p>
            {status.data?.setup_required
              ? "İlk hesabınız çalışma alanının admin kullanıcısı olacak."
              : register
                ? "Hesabınızı oluşturun; proje erişiminizi yöneticiniz tanımlayabilir."
                : "Çalışma alanınıza erişmek için giriş yapın."}
          </p>
          <ErrorMessage message={error || status.error} />
          <form onSubmit={submit}>
            {register && (
              <label>
                Ad soyad
                <input
                  name="name"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={100}
                />
              </label>
            )}
            <label>
              E-posta adresi
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Parola
              <input
                name="password"
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                required
                minLength={register ? 10 : 1}
                maxLength={128}
              />
              {register && <small>En az 10 karakter kullanın.</small>}
            </label>
            <button
              className="button button-primary"
              disabled={busy || status.loading}
            >
              {busy
                ? "Lütfen bekleyin…"
                : register
                  ? "Hesap oluştur"
                  : "Giriş yap"}
              <ArrowRight size={17} />
            </button>
          </form>
          {!status.data?.setup_required && (
            <button
              className="auth-switch"
              onClick={() => {
                setSignup(!signup);
                setError(null);
              }}
            >
              {register
                ? "Zaten hesabım var · Giriş yap"
                : "Hesabım yok · Kayıt ol"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
