import { useCallback, useEffect, useRef, useState } from "react";
import { checkConnection, type ConnectionState } from "./api";

export function useConnection() {
  const [state, setState] = useState<ConnectionState>("checking");
  const activeRequest = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setState("checking");
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    const result = await checkConnection(controller.signal);
    window.clearTimeout(timeout);
    // Ignore stale requests after navigation, retry or StrictMode remount.
    if (activeRequest.current === controller) setState(result);
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => {
      void refresh();
    }, 30_000);
    return () => {
      window.clearInterval(interval);
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [refresh]);

  return { state, refresh };
}
