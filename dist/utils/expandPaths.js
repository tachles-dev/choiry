"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.expandPaths = expandPaths;
const fast_glob_1 = __importDefault(require("fast-glob"));
const node_fs_1 = __importDefault(require("node:fs"));
async function expandPaths(patterns) {
    if (patterns.length === 0)
        return [];
    const literals = [];
    const globs = [];
    for (const p of patterns) {
        const pat = p.trim();
        if (!pat)
            continue;
        const hasGlobChars = /[*?\[\]{}!]/.test(pat);
        if (!hasGlobChars) {
            if (node_fs_1.default.existsSync(pat))
                literals.push(pat);
            continue;
        }
        // fast-glob works more reliably with forward slashes, even on Windows.
        globs.push(pat.replace(/\\/g, "/"));
    }
    const found = globs.length > 0
        ? await (0, fast_glob_1.default)(globs, {
            cwd: process.cwd(),
            onlyFiles: true,
            unique: true,
            dot: true,
            followSymbolicLinks: true,
        })
        : [];
    return [...new Set([...literals, ...found])].sort((a, b) => a.localeCompare(b));
}
//# sourceMappingURL=expandPaths.js.map