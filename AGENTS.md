# Linie

Blueprint-inspired network operations frontend template (React 19, strict TypeScript, Vite, Radix Themes, Lucide, Bun 1.5 toolchain) served by a Cloudflare Worker (`cf`).
Docs: [README](README.md) · [Architecture](docs/architecture.md) · [Deployment](docs/deployment.md) · [CI & Deploy](docs/ci.md) · [CHANGELOG](CHANGELOG.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- Local dev: run `bun run dev` in Herdr tab `dev server`; do not start background servers.
- Local HTTPS E2E: `NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem" PLAYWRIGHT_BASE_URL=https://linie.dev.hexly.ai bun run test:e2e`.
- Static & full checks: `bun run check` runs S1+S2 (`bun fmt --check --no-script && bun lint --no-script --max-warnings=0 && bun run typecheck`); `bun run verify` runs `check` + `test:coverage`.
- Local Git hook: `.githooks/pre-commit` (`core.hooksPath=.githooks`) checks staged format/lint, index-snapshot typecheck + unit tests, and `gitleaks`; run `bun run test:e2e` before pushing.
- `bun lint` lacks Biome's `css/*` rules (including `noImportantStyles` in `src/styles/app.css`); `gitleaks` covers secret scanning.
- Keep `jsdom` + `scripts/test-setup.ts` preload (with `scripts/jsdom.d.ts`) for `@testing-library/react` `renderHook` ViewModel tests; `scripts/verify-deployment.ts` narrows `fetcher` to avoid Bun's `fetch.preconnect` mismatch.

## Invariants

- Keep blueprint shell, Radix controls (SVG for topology/telemetry), and MVVM layers (`models`/`viewmodels`/`views`/`components`/`styles`).
- Sidebar starts expanded with one toolbar toggle; right companion starts closed as read-only local simulation; always keep demo status visible.
- `cloudflare.config.ts` and `cf` own build/deploy (`.cloudflare/output/v1/`); never add Wrangler config or deploy with Wrangler.
- For `/live.json` or `/api/live` and monitoring setup, use `system1-live`. Static `/live.json` is emitted at build output root with `Cache-Control: no-store` and `X-Robots-Tag: noindex`, served directly by Cloudflare Static Assets (`runWorkerFirst: ["/api/*"]`); anonymous `/api/live` remains active via `worker/index.ts` and unknown `/api/*` returns JSON 404.
- Keep Cloudflare credentials in GitHub `production` env, passed by name to [pipeline.yml](.github/workflows/pipeline.yml); never use `secrets: inherit`.
- Production deploy (`bun run deploy` or CD) requires authorization; deploys never authorize Git tags or Releases.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml); `quality / Z1: Gate` gates CD in [pipeline.yml](.github/workflows/pipeline.yml)).

- `L1 Unit` (aggregate LCOV `LF/LH >= 90%`, `FNF/FNH >= 90%`; `branches` N/A because Bun LCOV omits `BRF/BRH`): enforces `source-globs` over `src/models/**/*.ts`, `src/viewmodels/**/*.ts`, `worker/**/*.ts`, `scripts/verify-deployment.ts` (excludes tests, Views, and build config).
- `L2 Runtime`: `N/A` (Worker routes tested in Bun test `L1`); `L3 Integration`: `N/A` (covered by `L4` Playwright).

## Resources & Isolation

| Lane   | Endpoint / State                                | Boundary                                             |
| ------ | ----------------------------------------------- | ---------------------------------------------------- |
| Dev    | `https://linie.dev.hexly.ai` (`127.0.0.1:7064`) | Herdr tab `dev server`; local E2E targets it         |
| CI E2E | `http://127.0.0.1:17064` (`27064` reserved)     | `CI=true` isolated preview; refuses occupied port    |
| Prod   | `https://linie.hexly.ai` (Worker `linie`)       | Read-only unless deploy authorized; no `workers.dev` |
