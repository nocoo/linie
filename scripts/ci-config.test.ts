import { afterEach, describe, expect, it, vi } from "bun:test";
import { readFile } from "node:fs/promises";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("static /live.json configuration", () => {
  it("configures public/_headers with required headers for /live.json", async () => {
    const headers = await readFile("public/_headers", "utf8");
    const liveBlock = headers.match(/^\/live\.json\n((?:[ \t]+.+\n?)*)/m);
    expect(liveBlock).not.toBeNull();
    const block = liveBlock?.[1] ?? "";
    expect(block).toContain("Content-Type: application/json; charset=utf-8");
    expect(block).toContain("Cache-Control: no-store");
    expect(block).toContain("X-Robots-Tag: noindex");
  });

  it("routes /live.json directly to Cloudflare Static Assets while keeping /api/*", async () => {
    const { default: config } = await import("../cloudflare.config");
    const assets = config.worker.assets;
    expect(assets?.notFoundHandling).toBe("single-page-application");
    expect(Array.isArray(assets?.runWorkerFirst)).toBe(true);
    const rules = assets?.runWorkerFirst as string[];
    expect(rules).toContain("/api/*");
    expect(rules).not.toContain("/live.json");
    expect(rules).not.toContain("/*");
  });
});

describe("deployment secret boundaries", () => {
  it("passes only the named production secrets to the reusable deployment job", async () => {
    const deploy = await readFile(".github/workflows/pipeline.yml", "utf8");
    expect(deploy).toContain(
      `CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}`,
    );
    expect(deploy).not.toContain("secrets.CLOUDFLARE_ACCOUNT_ID");
    expect(deploy).not.toMatch(/secrets:\s*inherit/);
    const quality = await readFile(
      ".github/workflows/quality-slots.yml",
      "utf8",
    );
    expect(quality).not.toContain("secrets.");
  });
});

describe("browser CI isolation", () => {
  it("tests its own build with bundled Chromium, regardless of a public base URL", async () => {
    vi.stubEnv("CI", "true");
    vi.stubEnv("PLAYWRIGHT_BASE_URL", "https://linie.hexly.ai");
    const { default: config } = await import("../playwright.config");
    expect(config.use?.baseURL).toBe("http://127.0.0.1:17064");
    expect(config.use?.channel).toBe("chromium");
    expect(config.forbidOnly).toBe(true);
    expect(config.workers).toBe(4);
    expect(config.webServer).toMatchObject({
      command: "bun run build && bun run preview -- --port 17064 --strictPort",
      url: "http://127.0.0.1:17064/api/live",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    });
  });

  it("reuses the B1 build when LINIE_E2E_SKIP_BUILD is set", async () => {
    vi.stubEnv("CI", "true");
    vi.stubEnv("LINIE_E2E_SKIP_BUILD", "1");
    const { default: config } = await import("../playwright.config");
    expect(config.webServer).toMatchObject({
      command: "bun run preview -- --port 17064 --strictPort",
    });
  });

  it("never starts a background server for normal local tests", async () => {
    vi.stubEnv("CI", "");
    vi.stubEnv("PLAYWRIGHT_BASE_URL", "https://linie.dev.hexly.ai");
    const { default: config } = await import("../playwright.config");
    expect(config.webServer).toBeUndefined();
    expect(config.use?.channel).toBe("chrome");
    expect(config.use?.baseURL).toBe("https://linie.dev.hexly.ai");
  });
});
