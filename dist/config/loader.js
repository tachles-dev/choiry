"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadConfig = loadConfig;
const node_path_1 = __importDefault(require("node:path"));
const node_url_1 = require("node:url");
async function loadConfig(options = {}) {
    const cwd = options.cwd ?? process.cwd();
    const resolvedPath = node_path_1.default.resolve(cwd, options.configPath ?? "choiry.config.ts");
    // Ensure TS config can be loaded in Node.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("ts-node/register/transpile-only");
    const mod = await Promise.resolve(`${(0, node_url_1.pathToFileURL)(resolvedPath).href}`).then(s => __importStar(require(s)));
    const config = (mod.default ?? mod.config);
    if (!config || typeof config !== "object") {
        throw new Error(`Invalid config export in ${resolvedPath} (expected default export object).`);
    }
    return { config: config, resolvedPath };
}
//# sourceMappingURL=loader.js.map