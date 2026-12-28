import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SprintPoint } from "./SprintChart";

export default function SprintChartPlot({ data }: { data: SprintPoint[] }) {
  return (
    <div
      className="chart-live"
      role="img"
      aria-label="Planlanan ve tamamlanan sprint görevleri grafiği"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" />
          <YAxis />
          <Tooltip />
          <Line dataKey="planned" name="Planlanan" stroke="#94a3b8" />
          <Line dataKey="completed" name="Tamamlanan" stroke="#2563eb" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
