import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Project } from "../lib/types";
import { useResource } from "../lib/useResource";

type Workspace = {
  projects: Project[];
  project: Project | null;
  selectProject: (id: string) => void;
  reload: () => void;
  loading: boolean;
  error: string | null;
};
const Context = createContext<Workspace | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const resource = useResource<Project[]>("/projects", []);
  const [selected, setSelected] = useState(
    sessionStorage.getItem("scopeguard.project") || "",
  );
  const project =
    resource.data.find((project) => project.id === selected) ||
    resource.data[0] ||
    null;
  useEffect(() => {
    if (project) sessionStorage.setItem("scopeguard.project", project.id);
  }, [project]);
  return (
    <Context.Provider
      value={{
        projects: resource.data,
        project,
        selectProject: setSelected,
        reload: resource.refresh,
        loading: resource.loading,
        error: resource.error,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error("WorkspaceProvider gerekli");
  return value;
}
