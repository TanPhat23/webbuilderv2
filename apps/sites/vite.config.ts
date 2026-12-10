import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { redact } from "@tanstack/redact/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "../..", "");
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  // Redact swaps React for a smaller runtime. Off unless REDACT=1: on 0.3.1,
  // events in a portal skip its React ancestors (the editor canvas stops
  // responding, a popover click closes its dialog) and a controlled input
  // keeps keystrokes its onChange rejected.
  const useRedact = process.env.REDACT === "1";

  return {
    envDir: "../..",
    resolve: { tsconfigPaths: true },
    // Redact aliases React imports, so dependencies must be bundled for theirs
    // to be redirected too.
    ...(useRedact && { ssr: { noExternal: true } }),
    server: {
      port: 3001,
    },
    plugins: [
      tailwindcss(),
      tanstackStart({
        srcDirectory: "src",
        router: {
          routesDirectory: "app",
        },
      }),
      nitro({
        preset: "node-server",
        traceDeps: [
          "isomorphic-dompurify*",
          "jsdom*",
          "cssstyle*",
          "undici*",
          "tailwindcss*",
        ],
      }),
      viteReact(),
      useRedact && redact(),
    ],
  };
});
