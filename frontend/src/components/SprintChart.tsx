import { Activity } from "lucide-react";
import { lazy, Suspense } from "react";

const SprintChartPlot = lazy(() => import("./SprintChartPlot"));

export type SprintPoint = { name: string; planned: number; completed: number };

export function SprintChart({ data }: { data: SprintPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="chart-empty">
        <div className="chart-grid" aria-hidden="true" />
        <div className="chart-empty-content">
          <span className="empty-icon">
            <Activity size={24} strokeWidth={1.5} />
          </span>
          <h3>Sprint verileriniz burada şekillenecek</h3>
          <p>İlk sprintiniz analiz edildiğinde ilerlemeyi takip edin.</p>
        </div>
      </div>
    );
  }
  return (
    <Suspense
      fallback={
        <div className="chart-empty" role="status">
          Grafik yükleniyor…
        </div>
      }
    >
      <SprintChartPlot data={data} />
    </Suspense>
  );
}
