import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Job } from "./types";
import { useResource } from "./useResource";

export function useJob(onFinished: () => void, existing?: Job) {
  const [id, setId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resource = useResource<Job | null>(id ? `/jobs/${id}` : null, null);
  useEffect(() => {
    if (!id && existing && ["pending", "running"].includes(existing.status)) {
      setId(existing.id);
      resource.setData(existing);
    }
  }, [existing, id, resource.setData]);
  const completed = useRef<string | null>(null);
  const callback = useRef(onFinished);
  callback.current = onFinished;
  useEffect(() => {
    if (!id) return;
    if (resource.error) return;
    if (
      !resource.data ||
      ["pending", "running"].includes(resource.data.status)
    ) {
      const timer = window.setTimeout(resource.refresh, 2000);
      return () => window.clearTimeout(timer);
    }
    if (completed.current !== id) {
      completed.current = id;
      callback.current();
    }
  }, [id, resource.data, resource.error, resource.refresh]);
  async function run(path: string) {
    setStarting(true);
    setError(null);
    try {
      const job = await api<Job>(path, { method: "POST" });
      setId(job.id);
      resource.setData(job);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setStarting(false);
    }
  }
  const busy =
    starting ||
    Boolean(
      id &&
      !resource.error &&
      (!resource.data || ["pending", "running"].includes(resource.data.status)),
    );
  return {
    run,
    busy,
    job: resource.data,
    error: error || resource.error || resource.data?.error || null,
  };
}
