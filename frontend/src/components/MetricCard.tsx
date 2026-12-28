import type { LucideIcon } from "lucide-react";
import { Minus } from "lucide-react";

type Props = {
  title: string;
  icon: LucideIcon;
  color: string;
  description: string;
  score?: boolean;
  value?: number | null;
};

export function MetricCard({
  title,
  icon: Icon,
  color,
  description,
  score = true,
  value,
}: Props) {
  return (
    <article
      className={`metric-card ${value == null ? "" : "metric-populated"}`}
    >
      <div className="metric-heading">
        <span>{title}</span>
        <span className={`metric-icon ${color}`}>
          <Icon size={19} aria-hidden="true" />
        </span>
      </div>
      <div className="metric-value">
        <span aria-label={value == null ? "Henüz hesaplanmadı" : undefined}>
          {value ?? "—"}
        </span>
        {score && <small>/ 100</small>}
      </div>
      <div className="metric-baseline">
        <Minus size={13} aria-hidden="true" />
        <span>{description}</span>
      </div>
    </article>
  );
}
