import {
  Activity,
  FileText,
  FolderGit2,
  GitPullRequest,
  LayoutDashboard,
  ListTodo,
  FolderKanban,
  Settings2,
  ShieldAlert,
} from "lucide-react";

export const navigation = [
  { path: "/", label: "Ana Panel", icon: LayoutDashboard, section: "overview" },
  {
    path: "/projeler",
    label: "Projeler",
    icon: FolderKanban,
    section: "overview",
  },
  { path: "/depolar", label: "Depolar", icon: FolderGit2, section: "work" },
  {
    path: "/pull-requestler",
    label: "Pull Request’ler",
    icon: GitPullRequest,
    section: "work",
  },
  { path: "/issues", label: "Issues", icon: ListTodo, section: "work" },
  {
    path: "/sprint-analizi",
    label: "Sprint Analizi",
    icon: Activity,
    section: "analysis",
  },
  {
    path: "/bulgular",
    label: "Bulgular",
    icon: ShieldAlert,
    section: "analysis",
  },
  { path: "/raporlar", label: "Raporlar", icon: FileText, section: "analysis" },
  { path: "/ayarlar", label: "Ayarlar", icon: Settings2, section: "settings" },
] as const;
