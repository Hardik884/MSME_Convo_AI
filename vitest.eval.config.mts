import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// `npm run eval`: realistic cases sent to the real AI (uses free quota). Unit tests: `npm test`.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: { include: ["evals/**/*.eval.ts"], setupFiles: ["evals/setup.ts"], fileParallelism: false },
});
