import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig, type PluginOption } from "vite";

import manifest from "./package.json" with { type: "json" };

function staticLivePlugin(): PluginOption {
  const body = JSON.stringify({ status: "ok", version: manifest.version });
  return {
    name: "static-live",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        if (pathname === "/api/live") {
          res.statusCode = 301;
          res.setHeader("Location", "/live.json");
          res.end();
          return;
        }
        if (pathname !== "/live.json") return next();
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Robots-Tag", "noindex");
        res.end(req.method === "HEAD" ? undefined : body);
      });
    },
    generateBundle() {
      if (this.environment.name !== "client") return;
      this.emitFile({ type: "asset", fileName: "live.json", source: body });
    },
  };
}

export default defineConfig({
  plugins: [
    staticLivePlugin(),
    cloudflare({ inspectorPort: false, remoteBindings: false }),
    react(),
  ],
  define: { __APP_VERSION__: JSON.stringify(manifest.version) },
  server: {
    host: "127.0.0.1",
    port: 7064,
    strictPort: true,
    allowedHosts: ["linie.dev.hexly.ai"],
    watch: {
      ignored: [
        "**/coverage/**",
        "**/test-results/**",
        "**/playwright-report/**",
      ],
    },
  },
});
