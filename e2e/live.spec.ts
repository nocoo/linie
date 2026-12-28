import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import manifest from "../package.json" with { type: "json" };

const repoRoot = path.resolve(import.meta.dirname, "..");

test("emits static /live.json, _headers, and /api/live 301 _redirects without legacy /api/live asset", () => {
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
  expect(existsSync(path.join(assetsDir, "api/live"))).toBe(false);
  expect(existsSync(path.join(assetsDir, "api/live.json"))).toBe(false);

  const headers = readFileSync(path.join(assetsDir, "_headers"), "utf8");
  const liveBlock = headers.match(/^\/live\.json\n((?:[ \t]+.+\n?)*)/m);
  expect(liveBlock).not.toBeNull();
  const block = liveBlock?.[1] ?? "";
  expect(block).toContain("Content-Type: application/json; charset=utf-8");
  expect(block).toContain("Cache-Control: no-store");
  expect(block).toContain("X-Robots-Tag: noindex");

  const redirects = readFileSync(path.join(assetsDir, "_redirects"), "utf8");
  expect(redirects).toMatch(/^\/api\/live\s+\/live\.json\s+301$/m);
});

test("serves /live.json and permanently redirects /api/live without HTML fallback", async ({
  request,
  page,
}) => {
  const staticLive = await request.get("/live.json", { maxRedirects: 0 });
  expect(staticLive.status()).toBe(200);
  expect(staticLive.headers()["content-type"]).toBe(
    "application/json; charset=utf-8",
  );
  expect(staticLive.headers()["cache-control"]).toContain("no-store");
  expect(staticLive.headers()["x-robots-tag"]).toContain("noindex");
  expect(await staticLive.json()).toEqual({
    status: "ok",
    version: manifest.version,
  });

  const legacy = await request.get("/api/live", { maxRedirects: 0 });
  expect(legacy.status()).toBe(301);
  expect(legacy.headers().location).toMatch(/\/live\.json$/);

  await page.goto("/");
  await expect(page.locator(".version-pill")).toHaveText(
    `v${manifest.version}`,
  );
  await expect(page.locator(".footer-signature")).toContainText(
    `v${manifest.version}`,
  );
});
