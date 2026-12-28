import { afterEach, describe, expect, it, vi } from "vitest";
import { checkConnection } from "./api";

afterEach(() => vi.unstubAllGlobals());

const response = (body: unknown, ok = true) => ({ ok, json: async () => body });

describe("connection health", () => {
  it("requires both the API and database to be ready", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          response({ status: "ok", service: "scopeguard-api" }),
        )
        .mockResolvedValueOnce(
          response({ status: "ready", database: "connected" }),
        ),
    );
    expect(await checkConnection(new AbortController().signal)).toBe(
      "connected",
    );
  });

  it("distinguishes database failure from an offline backend", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          response({ status: "ok", service: "scopeguard-api" }),
        )
        .mockResolvedValueOnce(response({ status: "unavailable" }, false)),
    );
    expect(await checkConnection(new AbortController().signal)).toBe(
      "degraded",
    );
  });

  it("handles network failure without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    expect(await checkConnection(new AbortController().signal)).toBe("offline");
  });

  it("does not accept unrelated services as ScopeGuard", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ status: "ok" })),
    );
    expect(await checkConnection(new AbortController().signal)).toBe("offline");
  });
});
