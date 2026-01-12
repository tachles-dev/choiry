"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadConfig = loadConfig;
const node_path_1 = __importDefault(require("node:path"));
async function loadConfig(options = {}) {
    const cwd = options.cwd ?? process.cwd();
    const resolvedPath = node_path_1.default.resolve(cwd, options.configPath ?? "choiry.config.ts");
    // Ensure TS config can be loaded in Node.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    try {
        require("ts-node/register/transpile-only");
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error([
            "Choiry could not load TypeScript config because ts-node is missing.",
            "",
            `Missing module: ts-node/register/transpile-only (${msg})`,
            "",
            "Fix:",
            "- If using npx, force the latest version: npx @tachles/choiry@latest generate",
            "- Or clear npx cache / reinstall so dependencies are installed.",
        ].join("\n"));
    }
    // Clear require cache so repeated calls (watch/reload) pick up config changes.
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete require.cache[resolvedPath];
    // Load via CommonJS require so it works even when the consumer project is ESM.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(resolvedPath);
    const config = (mod.default ?? mod.config);
    if (!config || typeof config !== "object") {
        throw new Error(`Invalid config export in ${resolvedPath} (expected default export object).`);
    }
    return { config: config, resolvedPath };
}
//# sourceMappingURL=loader.js.map