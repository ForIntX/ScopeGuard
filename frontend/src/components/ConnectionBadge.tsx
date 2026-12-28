import type { ConnectionState } from "../lib/api";

const labels: Record<ConnectionState, string> = {
  checking: "Bağlantı kontrol ediliyor",
  connected: "Sistem bağlantısı hazır",
  degraded: "Veritabanına erişilemiyor",
  offline: "Backend bağlantısı yok",
};

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  return (
    <span className={`connection connection-${state}`} role="status">
      <i />
      {labels[state]}
    </span>
  );
}
