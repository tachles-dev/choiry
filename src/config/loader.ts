import path from "node:path";
import { pathToFileURL } from "node:url";

import type { ChoiryConfig } from "./types";

export interface LoadConfigOptions {
  configPath?: string;
  cwd?: string;
}

export async function loadConfig(options: LoadConfigOptions = {}): Promise<{
  config: ChoiryConfig;
  resolvedPath: string;
}> {
  const cwd = options.cwd ?? process.cwd();
  const resolvedPath = path.resolve(cwd, options.configPath ?? "choiry.config.ts");

  // Ensure TS config can be loaded in Node.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("ts-node/register/transpile-only");

  const mod = await import(pathToFileURL(resolvedPath).href);
  const config = (mod.default ?? mod.config) as unknown;

  if (!config || typeof config !== "object") {
    throw new Error(`Invalid config export in ${resolvedPath} (expected default export object).`);
  }

  return { config: config as ChoiryConfig, resolvedPath };
}
