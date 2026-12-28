import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
const user = {
  id: "user-1",
  name: "Test Admin",
  email: "admin@example.com",
  role: "admin",
  is_active: true,
};
const project = {
  id: "project-1",
  name: "Test Project",
  description: "",
  created_at: "2026-10-07T00:00:00Z",
};
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
function renderApp(path = "/", signedIn = true) {
  if (signedIn) sessionStorage.setItem("scopeguard.token", "test-token");
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    let data: unknown = [];
    if (url.endsWith("/auth/me")) data = user;
    if (url.endsWith("/auth/status")) data = { setup_required: false };
    if (url.endsWith("/projects"))
      data = options?.method === "POST" ? project : [project];
    if (url.endsWith("/health"))
      data = { status: "ok", service: "scopeguard-api" };
    if (url.endsWith("/health/ready"))
      data = { status: "ready", database: "connected" };
    return { ok: true, status: 200, json: async () => data };
  });
  vi.stubGlobal("fetch", fetchMock);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return fetchMock;
}
describe("workspace pages", () => {
  it("requires sign-in before opening private pages", async () => {
    renderApp("/depolar", false);
    expect(
      await screen.findByRole("heading", { name: "Tekrar hoş geldiniz" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Giriş yap" }),
    ).toBeInTheDocument();
  });
  it("opens the repository form instead of a disabled placeholder", async () => {
    renderApp("/depolar");
    const add = await screen.findByRole("button", { name: "Depo ekle" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Depo sahibi")).toBeInTheDocument();
    expect(screen.getByLabelText("Depo adı")).toBeInTheDocument();
  });
  it("submits project form data to the backend", async () => {
    const fetchMock = renderApp("/projeler");
    fireEvent.click(
      await screen.findByRole("button", { name: "Proje oluştur" }),
    );
    fireEvent.change(screen.getByLabelText("Proje adı"), {
      target: { value: "New project" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, options]) =>
            url.endsWith("/projects") &&
            options?.method === "POST" &&
            String(options.body).includes("New project"),
        ),
      ).toBe(true),
    );
  });
  it("submits the selected provider and GitLab subgroup path", async () => {
    const fetchMock = renderApp("/depolar");
    const add = await screen.findByRole("button", { name: "Depo ekle" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    const provider = screen.getByRole("combobox", { name: "Sağlayıcı" });
    expect(provider).toHaveValue("github");
    expect(screen.getByRole("option", { name: "GitHub" })).toHaveValue(
      "github",
    );
    expect(screen.getByRole("option", { name: "GitLab" })).toHaveValue(
      "gitlab",
    );
    fireEvent.change(provider, { target: { value: "gitlab" } });
    fireEvent.change(screen.getByLabelText("Depo sahibi"), {
      target: { value: "team/sub-group" },
    });
    fireEvent.change(screen.getByLabelText("Depo adı"), {
      target: { value: "api" },
    });
    expect(screen.getByLabelText("Varsayılan dal")).toHaveValue("main");
    fireEvent.click(screen.getByRole("button", { name: "Depoyu ekle" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/repositories$/),
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"provider":"gitlab"'),
        }),
      ),
    );
  });

  it("shows GitLab, Jira and Webhook settings with legacy integration data", async () => {
    renderApp("/ayarlar");
    for (const name of ["GitLab", "Jira", "Webhook"]) {
      expect(
        await screen.findByRole("heading", { name: name + " entegrasyonu" }),
      ).toBeInTheDocument();
    }
    expect(
      await screen.findByLabelText("GitLab erişim tokenı"),
    ).toHaveAttribute("type", "password");
    expect(screen.getByLabelText("Jira API tokenı")).toHaveAttribute(
      "type",
      "password",
    );
    expect(screen.getByLabelText("Webhook gizli anahtarı")).toHaveAttribute(
      "minlength",
      "16",
    );
    for (const name of ["GitHub", "GitLab"]) {
      expect(screen.getByLabelText(name + " webhook adresi")).toHaveValue(
        `${window.location.origin}/api/v1/webhooks/${name.toLowerCase()}/${project.id}`,
      );
    }
  });

  it("enables a local LLM for the selected project immediately", async () => {
    const fetchMock = renderApp("/ayarlar");
    const toggle = await screen.findByRole("checkbox", {
      name: "Yerel LLM'i etkinleştir",
    });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    const request = fetchMock.mock.calls.find(([url]) =>
      url.endsWith("/integrations/llm"),
    )?.[1];
    expect(request?.method).toBe("POST");
    expect(JSON.parse(String(request?.body))).toEqual({
      project_id: project.id,
      enabled: true,
      provider: "ollama",
      base_url: "http://127.0.0.1:11434",
      model: "qwen2.5-coder:3b",
    });
  });

  it("discovers local models and preserves custom server addresses", async () => {
    const fetchMock = renderApp("/ayarlar");
    const provider = await screen.findByLabelText("Sağlayıcı");
    fireEvent.change(provider, { target: { value: "local" } });
    const address = screen.getByLabelText("Sunucu adresi");
    expect(address).toHaveValue("http://127.0.0.1:8080/v1");
    fireEvent.change(address, { target: { value: "http://my-server:9000" } });
    fireEvent.change(provider, { target: { value: "ollama" } });
    expect(address).toHaveValue("http://my-server:9000");
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        reachable: true,
        models: ["test-model"],
        model_available: false,
      }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Bağlantıyı test et" }));
    fireEvent.click(await screen.findByRole("button", { name: "test-model" }));
    expect(screen.getByLabelText("Model adı")).toHaveValue("test-model");
  });
});
