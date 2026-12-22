import fs from "node:fs";
import { vi } from "vitest";

// The AI code is server-only; the evaluation runs it directly in Node.
vi.mock("server-only", () => ({}));

// Load API keys and model settings from .env.local (never printed).
if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
