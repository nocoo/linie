import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import manifest from "../package.json" with { type: "json" };

const repoRoot = path.resolve(import.meta.dirname, "..");

test("emits static /live.json artifact and _headers in build output", () => {
  const assetsDir = path.join(
    repoRoot,
    ".cloudflare/output/v1/workers/default/assets",
  );
  const rawLive = readFileSync(path.join(assetsDir, "live.json"), "utf8");
  expect(Buffer.byteLength(rawLive, "utf8")).toBeLessThanOrEqual(4096);
  expect(rawLive).toBe(
    JSON.stringify({ status: "ok", version: manifest.version }),
  );
  expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);

  const headers = readFileSync(path.join(assetsDir, "_headers"), "utf8");
  const liveBlock = headers.match(/^\/live\.json\n((?:[ \t]+.+\n?)*)/m);
  expect(liveBlock).not.toBeNull();
  const block = liveBlock?.[1] ?? "";
  expect(block).toContain("Content-Type: application/json; charset=utf-8");
  expect(block).toContain("Cache-Control: no-store");
  expect(block).toContain("X-Robots-Tag: noindex");
});

test("serves the versioned health contract without redirects or HTML fallback", async ({
  request,
  page,
}) => {
  const staticLive = await request.get("/live.json", { maxRedirects: 0 });
  expect(staticLive.status()).toBe(200);
  expect(staticLive.headers()["content-type"]).toContain("application/json");
  expect(await staticLive.json()).toEqual({
    status: "ok",
    version: manifest.version,
  });

  const response = await request.get("/api/live", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/json");
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(await response.json()).toEqual({
    status: "ok",
    service: "linie",
    version: manifest.version,
    scope: "worker-liveness",
    dataMode: "simulation",
  });
  const head = await request.head("/api/live");
  expect(head.status()).toBe(200);
  expect(await head.body()).toHaveLength(0);
  expect((await request.post("/api/live")).status()).toBe(405);
  const missing = await request.get("/api/missing");
  expect(missing.status()).toBe(404);
  expect(missing.headers()["content-type"]).toContain("application/json");
  await page.goto("/");
  await expect(page.locator(".version-pill")).toHaveText(
    `v${manifest.version}`,
  );
  await expect(page.locator(".footer-signature")).toContainText(
    `v${manifest.version}`,
  );
});
