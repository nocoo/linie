import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { verifyDeployment } from "./verify-deployment";

const html =
  '<html><script src="/assets/app-abc.js"></script><link href="/assets/app-abc.css"></html>';
const staticLiveOk = () =>
  new Response(JSON.stringify({ status: "ok", version: "0.2.0" }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
const legacyRedirect = () =>
  new Response(null, {
    status: 301,
    headers: { location: "/live.json" },
  });
let directory: string;
let responses: Map<string, Response>;
let fetcher: ReturnType<
  typeof vi.fn<(input: URL, init?: RequestInit) => Promise<Response>>
>;
const run = () =>
  verifyDeployment(
    {
      origin: "https://linie.example",
      assetsDirectory: directory,
      version: "0.2.0",
    },
    fetcher,
  );

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "linie-deployment-test-"));
  await mkdir(join(directory, "assets"));
  await writeFile(join(directory, "index.html"), html);
  await writeFile(
    join(directory, "assets/app-abc.js"),
    "console.log('linie');",
  );
  await writeFile(join(directory, "assets/app-abc.css"), "body{margin:0}");
  responses = new Map([
    ["/live.json", staticLiveOk()],
    ["/api/live", legacyRedirect()],
    ["/", new Response(html, { headers: { "content-type": "text/html" } })],
    ["/assets/app-abc.js", new Response("console.log('linie');")],
    ["/assets/app-abc.css", new Response("body{margin:0}")],
  ]);
  fetcher = vi.fn<(input: URL, init?: RequestInit) => Promise<Response>>(
    async (input) => {
      const response = responses.get(input.pathname);
      return response
        ? response.clone()
        : new Response("missing", { status: 404 });
    },
  );
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

describe("production deployment verification", () => {
  it("verifies /live.json, /api/live 301 redirect, homepage references and asset bytes", async () => {
    vi.stubGlobal("fetch", fetcher);
    const result = await verifyDeployment({
      origin: "https://linie.example",
      assetsDirectory: directory,
      version: "0.2.0",
    });
    expect(result.version).toBe("0.2.0");
    expect(result.assets).toHaveLength(2);
    expect(
      result.assets.every((asset) => /^[a-f0-9]{64}$/.test(asset.sha256)),
    ).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(5);
    for (const [url, options] of fetcher.mock.calls) {
      expect(options?.redirect).toBe(
        url.pathname === "/api/live" ? "manual" : "error",
      );
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("rejects insecure origins before any request", async () => {
    await expect(
      verifyDeployment(
        {
          origin: "http://linie.example",
          assetsDirectory: directory,
          version: "0.2.0",
        },
        fetcher,
      ),
    ).rejects.toThrow("HTTPS");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fails on an unhealthy status code or network error", async () => {
    responses.set("/live.json", new Response("failure", { status: 503 }));
    await expect(run()).rejects.toThrow("Unexpected HTTP status");
    fetcher.mockRejectedValueOnce(new Error("connection failed"));
    await expect(run()).rejects.toThrow("connection failed");
  });

  it("rejects invalid /live.json headers, payload, or oversized response", async () => {
    responses.set("/live.json", new Response("<html>fallback</html>"));
    await expect(run()).rejects.toThrow();
    responses.set(
      "/live.json",
      new Response(JSON.stringify({ status: "ok", version: "0.2.0" }), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        },
      }),
    );
    await expect(run()).rejects.toThrow();
    responses.set(
      "/live.json",
      new Response(JSON.stringify({ status: "ok", version: "9.9.9" }), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
          "x-robots-tag": "noindex",
        },
      }),
    );
    await expect(run()).rejects.toThrow();
    responses.set(
      "/live.json",
      new Response("x".repeat(5000), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
          "x-robots-tag": "noindex",
        },
      }),
    );
    await expect(run()).rejects.toThrow("4096");
  });

  it("rejects missing or misdirected /api/live 301 redirect", async () => {
    responses.set("/api/live", new Response("ok", { status: 200 }));
    await expect(run()).rejects.toThrow("Expected HTTP 301");
    responses.set(
      "/api/live",
      new Response(null, { status: 301, headers: { location: "/other" } }),
    );
    await expect(run()).rejects.toThrow("Unexpected /api/live redirect");
  });

  it.each([
    '<script src="/assets/app-abc.js"></script>',
    '<link href="/assets/app-abc.css">',
  ])("requires both entry types in the local build", async (markup) => {
    await writeFile(join(directory, "index.html"), markup);
    await expect(run()).rejects.toThrow("Build has no");
  });

  it("rejects an invalid homepage content type", async () => {
    responses.set("/", Response.json({ error: "not html" }));
    await expect(run()).rejects.toThrow();
    responses.set("/", new Response(null));
    await expect(run()).rejects.toThrow();
  });

  it("rejects stale HTML, missing assets and mismatched bytes", async () => {
    responses.set(
      "/",
      new Response("<html>old build</html>", {
        headers: { "content-type": "text/html" },
      }),
    );
    await expect(run()).rejects.toThrow("Production HTML does not reference");
    responses.set(
      "/",
      new Response(html, { headers: { "content-type": "text/html" } }),
    );
    responses.delete("/assets/app-abc.js");
    await expect(run()).rejects.toThrow("Unexpected HTTP status");
    responses.set("/assets/app-abc.js", new Response("old bundle"));
    await expect(run()).rejects.toThrow("Production asset differs");
  });
});
