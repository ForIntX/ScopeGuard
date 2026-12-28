export type User = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "developer";
  is_active: boolean;
};
export type Project = {
  id: string;
  name: string;
  description: string;
  created_at: string;
};
export type Repository = {
  id: string;
  project_id: string;
  owner: string;
  repo_name: string;
  provider: string;
  default_branch: string;
  last_synced_at: string | null;
  created_at: string;
};
export type AuthResponse = { access_token: string; user: User };
export type PullRequest = {
  id: string;
  repository_id: string;
  external_id: string;
  title: string;
  description: string;
  author: string;
  status: string;
  url: string;
  created_at: string;
  merged_at: string | null;
};
export type Task = {
  id: string;
  project_id: string;
  repository_id: string | null;
  sprint_id: string | null;
  external_id: string | null;
  title: string;
  description: string;
  status: string;
  assignee: string;
  labels: string[];
};
export type Sprint = {
  id: string;
  project_id: string;
  name: string;
  goal: string;
  start_date: string;
  end_date: string;
  status: string;
};
export type Finding = {
  id: string;
  project_id: string;
  repository_id: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  recommendation: string;
  file_path: string;
  line_number: number;
  status: string;
  source: string;
};
export type Job = {
  id: string;
  kind: string;
  status: string;
  error: string | null;
  created_at: string;
  result: {
    summary?: string;
    scanned_files?: number;
    eligible_files?: number;
    partial?: boolean;
    security_score?: number;
    quality_score?: number;
    languages?: string[];
    warnings?: string[];
    window?: string;
  } | null;
};
export type SprintResult = {
  provider?: string;
  ai_generated?: boolean;
  warnings?: string[];
  score: number | null;
  task_completion_score: number;
  code_alignment_score: number;
  semantic_alignment_score: number;
  unplanned_work_penalty: number;
  planned_tasks: number;
  completed_tasks: number;
  linked_commits: number;
  linked_prs: number;
  explanation: string;
  aligned_work: string[];
  unrelated_work: string[];
  incomplete_tasks: string[];
};
export type Report = {
  id: string;
  name: string;
  sprint_id: string;
  created_at: string;
  snapshot: {
    analysis: SprintResult;
    security_score: number | null;
    quality_score: number | null;
  };
};
export const roleLabels = {
  admin: "Admin",
  manager: "Yönetici",
  developer: "Geliştirici",
};
export function dateLabel(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("tr-TR", {
        dateStyle: "medium",
        timeZone: "Europe/Istanbul",
      }).format(new Date(value))
    : "Henüz yok";
}
