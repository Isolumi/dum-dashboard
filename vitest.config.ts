import viteReact from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { defineProject, mergeConfig } from "vitest/config";
import { defineConfig } from "vitest/config";

const base = defineConfig({
  plugins: [tsconfigPaths({ projects: ["./tsconfig.json"] })],
  test: {
    exclude: ["**/node_modules/**", ".claude/worktrees/**"],
  },
});

export default mergeConfig(
  base,
  defineConfig({
    test: {
      projects: [
        // Unit tests (.ts): use TanStack Start plugin for createServerFn transform
        mergeConfig(
          defineProject({
            plugins: [
              tsconfigPaths({ projects: ["./tsconfig.json"] }),
              tanstackStart({
                router: {
                  routeFileIgnorePattern: "\\.(?:domain|functions|schemas)\\.ts$",
                },
              }),
            ],
            test: {
              name: "unit",
              include: [
                "src/**/-*.test.ts",
                "tests/**/-*.test.ts",
                "shared/**/-*.test.ts",
                "gateway/src/**/-*.test.ts",
              ],
              exclude: [
                "src/homelab/-homelab.functions.test.ts",
                "src/routes/jobs/-jobs.functions.test.ts",
                "src/routes/buy-list/-buy-list.functions.test.ts",
                "src/routes/monies/-monies.functions.test.ts",
                "src/routes/todos/-todos.functions.test.ts",
              ],
              environment: "node",
              env: {
                VITE_SUPABASE_URL: "http://localhost",
                VITE_SUPABASE_PUBLISHABLE_KEY: "test",
                SUPABASE_SECRET_KEY: "test-secret",
                GOOGLE_CLIENT_ID: "test-google-client-id",
                GOOGLE_CLIENT_SECRET: "test-google-client-secret",
                GOOGLE_TOKEN_ENCRYPTION_KEY: "test-google-token-encryption-key",
                GATEWAY_URL: "http://gateway.internal:8080",
              },
            },
          }),
          {},
        ),
        // Server-function tests: keep handlers directly callable without the RPC transform.
        defineProject({
          plugins: [tsconfigPaths({ projects: ["./tsconfig.json"] })],
          test: {
            name: "server-unit",
            include: [
              "src/homelab/-homelab.functions.test.ts",
              "src/routes/jobs/-jobs.functions.test.ts",
              "src/routes/buy-list/-buy-list.functions.test.ts",
              "src/routes/monies/-monies.functions.test.ts",
              "src/routes/todos/-todos.functions.test.ts",
            ],
            environment: "node",
            env: {
              GATEWAY_URL: "http://gateway.internal:8080",
            },
          },
        }),
        // Component tests (.tsx): use jsdom environment, no TanStack Start plugin
        defineProject({
          plugins: [tsconfigPaths({ projects: ["./tsconfig.json"] }), viteReact()],
          test: {
            name: "components",
            setupFiles: ["src/hooks/-setup.ts"],
            include: ["src/**/-*.test.tsx"],
            environment: "jsdom",
          },
        }),
      ],
    },
  }),
);
