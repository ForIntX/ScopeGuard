export type ConnectionState = "checking" | "connected" | "degraded" | "offline";

export const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(
  /\/$/,
  "",
);

export function accessToken() {
  return sessionStorage.getItem("scopeguard.token");
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");
  const token = accessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${apiBase}/api/v1${path}`, { ...options, headers });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new Error(
      "Backend'e ulaşılamıyor. Bağlantınızı kontrol edip tekrar deneyin.",
    );
  }
  if (!response.ok) {
    if (response.status === 401 && token)
      window.dispatchEvent(new Event("scopeguard:logout"));
    const body = await response.json().catch(() => ({}));
    const detail = body.detail;
    throw new Error(
      typeof detail === "string"
        ? detail
        : response.status === 422
          ? "Form alanlarını kontrol edin."
          : "İşlem tamamlanamadı. Lütfen tekrar deneyin.",
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

async function getJson(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${apiBase}${path}`, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Servise erişilemiyor");
  return response.json();
}

function hasField(value: unknown, key: string, expected: string): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    key in value &&
    (value as Record<string, unknown>)[key] === expected
  );
}

export async function checkConnection(
  signal: AbortSignal,
): Promise<ConnectionState> {
  // Liveness distinguishes a database outage from a stopped API.
  try {
    const health = await getJson("/health", signal);
    if (
      !hasField(health, "status", "ok") ||
      !hasField(health, "service", "scopeguard-api")
    )
      return "offline";
  } catch {
    return "offline";
  }
  try {
    const ready = await getJson("/health/ready", signal);
    return hasField(ready, "status", "ready") &&
      hasField(ready, "database", "connected")
      ? "connected"
      : "degraded";
  } catch {
    return "degraded";
  }
}
