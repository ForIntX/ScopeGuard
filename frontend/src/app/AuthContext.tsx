import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api, accessToken } from "../lib/api";
import type { AuthResponse, User } from "../lib/types";
import { LoadingState } from "../components/Feedback";

type Auth = {
  user: User | null;
  ready: boolean;
  accept: (response: AuthResponse) => void;
  logout: () => void;
  refresh: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const logout = useCallback(() => {
    sessionStorage.removeItem("scopeguard.token");
    setUser(null);
  }, []);
  const refresh = useCallback(async () => {
    setUser(await api<User>("/auth/me"));
  }, []);
  useEffect(() => {
    let active = true;
    if (accessToken())
      api<User>("/auth/me")
        .then((user) => {
          if (active) setUser(user);
        })
        .catch(() => {
          if (active) logout();
        })
        .finally(() => {
          if (active) setReady(true);
        });
    else setReady(true);
    window.addEventListener("scopeguard:logout", logout);
    return () => {
      active = false;
      window.removeEventListener("scopeguard:logout", logout);
    };
  }, [logout]);
  function accept(response: AuthResponse) {
    sessionStorage.setItem("scopeguard.token", response.access_token);
    setUser(response.user);
  }
  return (
    <Context.Provider value={{ user, ready, accept, logout, refresh }}>
      {children}
    </Context.Provider>
  );
}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("AuthProvider gerekli");
  return value;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <LoadingState />;
  return user ? (
    children
  ) : (
    <Navigate to="/giris" replace state={{ from: location.pathname }} />
  );
}
