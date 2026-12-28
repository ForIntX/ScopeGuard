import { AlertCircle, LoaderCircle } from "lucide-react";

export function ErrorMessage({ message }: { message: string | null }) {
  return message ? (
    <div className="error-message" role="alert">
      <AlertCircle size={17} />
      <span>{message}</span>
    </div>
  ) : null;
}

export function LoadingState() {
  return (
    <div className="loading-state" role="status">
      <LoaderCircle size={24} className="spin" />
      Veriler yükleniyor…
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`status-badge badge-${tone}`}>{children}</span>;
}
