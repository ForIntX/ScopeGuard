import { Link, Route, Routes } from "react-router-dom";
import { AppLayout } from "../layouts/AppLayout";
import { DashboardPage } from "../pages/DashboardPage";
import { SettingsPage } from "../pages/SettingsPage";
import { RepositoryDetailPage } from "../pages/RepositoryDetailPage";
import { PullRequestsPage } from "../pages/PullRequestsPage";
import { IssuesPage } from "../pages/IssuesPage";
import { SprintsPage } from "../pages/SprintsPage";
import { SprintDetailPage } from "../pages/SprintDetailPage";
import { FindingsPage } from "../pages/FindingsPage";
import { ReportsPage } from "../pages/ReportsPage";
import { AuthProvider, RequireAuth } from "./AuthContext";
import { WorkspaceProvider } from "./WorkspaceContext";
import { AuthPage } from "../pages/AuthPage";
import { ProjectsPage } from "../pages/ProjectsPage";
import { RepositoriesPage } from "../pages/RepositoriesPage";

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="giris" element={<AuthPage />} />
        <Route
          element={
            <RequireAuth>
              <WorkspaceProvider>
                <AppLayout />
              </WorkspaceProvider>
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="projeler" element={<ProjectsPage />} />
          <Route path="depolar" element={<RepositoriesPage />} />
          <Route path="depolar/:id" element={<RepositoryDetailPage />} />
          <Route path="pull-requestler" element={<PullRequestsPage />} />
          <Route path="issues" element={<IssuesPage />} />
          <Route path="sprint-analizi" element={<SprintsPage />} />
          <Route path="sprint-analizi/:id" element={<SprintDetailPage />} />
          <Route path="bulgular" element={<FindingsPage />} />
          <Route path="raporlar" element={<ReportsPage />} />
          <Route path="ayarlar" element={<SettingsPage />} />
          <Route
            path="*"
            element={
              <div className="not-found">
                <h1>Sayfa bulunamadı</h1>
                <p>Bu adres çalışma alanınızda bulunmuyor.</p>
                <Link to="/" className="button button-primary">
                  Ana panele dön
                </Link>
              </div>
            }
          />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
