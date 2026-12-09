# Linie

Blueprint-inspired network operations frontend template (React 19, strict TypeScript, Vite, Radix Themes, Lucide, Biome) served by a Cloudflare Worker (`cf`).
Docs: [README](README.md) · [Architecture](docs/architecture.md) · [Deployment](docs/deployment.md) · [CI & Deploy](docs/ci.md) · [CHANGELOG](CHANGELOG.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- Local dev: run `npm run dev` in Herdr tab `dev server`; do not start background servers.
- Local HTTPS E2E: `NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem" PLAYWRIGHT_BASE_URL=https://linie.dev.hexly.ai npm run test:e2e`.
- No local Git hooks (`planned`); run `npm run check` before commits and `npm run test:e2e` before pushing.

## Invariants

- Keep blueprint shell, Radix controls (SVG for topology/telemetry), and MVVM layers (`models`/`viewmodels`/`views`/`components`/`styles`).
- Sidebar starts expanded with one toolbar toggle; right companion starts closed as read-only local simulation; always keep demo status visible.
- `cloudflare.config.ts` and `cf` own build/deploy (`.cloudflare/output/v0/`); never add Wrangler config or deploy with Wrangler.
- Anonymous `/api/live` returns Worker liveness and `package.json` version with `Cache-Control: no-store`; unknown `/api/*` returns JSON 404.
- Keep Cloudflare credentials in GitHub `production` env, passed by name to [pipeline.yml](.github/workflows/pipeline.yml); never use `secrets: inherit`.
- Production deploy (`npm run deploy` or CD) requires authorization; deploys never authorize Git tags or Releases.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml); `quality / Z1: Gate` gates CD in [pipeline.yml](.github/workflows/pipeline.yml)).

- `L1 Unit` (90% st/fn/ln, 85% br): covers `src/models`, `src/viewmodels`, `worker`, `scripts/verify-deployment.ts` (excludes Views and build config).
- `L2 Runtime`: `N/A` (Worker routes tested in `L1`); `L3 Integration`: `N/A` (covered by `L4` Playwright).

## Resources & Isolation

| Lane   | Endpoint / State                                | Boundary                                             |
| ------ | ----------------------------------------------- | ---------------------------------------------------- |
| Dev    | `https://linie.dev.hexly.ai` (`127.0.0.1:7064`) | Herdr tab `dev server`; local E2E targets it         |
| CI E2E | `http://127.0.0.1:17064` (`27064` reserved)     | `CI=true` isolated preview; refuses occupied port    |
| Prod   | `https://linie.hexly.ai` (Worker `linie`)       | Read-only unless deploy authorized; no `workers.dev` |
