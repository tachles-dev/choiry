"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeGeneratedOutput = writeGeneratedOutput;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function assertRelativePathSafe(rel) {
    if (rel.startsWith("/") || rel.startsWith("\\"))
        throw new Error(`Invalid output path: ${rel}`);
    if (rel.includes(".." + node_path_1.default.posix.sep) || rel.includes(".." + node_path_1.default.win32.sep) || rel === "..") {
        throw new Error(`Path traversal detected in output path: ${rel}`);
    }
}
function stableHash(files) {
    const h = node_crypto_1.default.createHash("sha256");
    const sorted = files
        .slice()
        .sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    for (const f of sorted) {
        h.update(f.relativePath);
        h.update("\0");
        h.update(f.content);
        h.update("\0\0");
    }
    return h.digest("hex");
}
function readAllFiles(dir) {
    if (!node_fs_1.default.existsSync(dir))
        return [];
    const out = [];
    const walk = (d) => {
        for (const ent of node_fs_1.default.readdirSync(d, { withFileTypes: true })) {
            const abs = node_path_1.default.join(d, ent.name);
            if (ent.isDirectory())
                walk(abs);
            else
                out.push(abs);
        }
    };
    walk(dir);
    return out;
}
function computeExistingHash(outputDir) {
    if (!node_fs_1.default.existsSync(outputDir))
        return null;
    const files = readAllFiles(outputDir)
        .map((abs) => node_path_1.default.relative(outputDir, abs).replace(/\\/g, "/"))
        .sort((a, b) => a.localeCompare(b));
    const h = node_crypto_1.default.createHash("sha256");
    for (const rel of files) {
        const abs = node_path_1.default.join(outputDir, rel);
        h.update(rel);
        h.update("\0");
        h.update(node_fs_1.default.readFileSync(abs));
        h.update("\0\0");
    }
    return h.digest("hex");
}
function writeGeneratedOutput(outputDir, files) {
    const absOutputDir = node_path_1.default.resolve(process.cwd(), outputDir);
    if (!absOutputDir || absOutputDir.length < 3) {
        throw new Error(`Refusing to write to suspicious output dir: ${absOutputDir}`);
    }
    const desiredHash = stableHash(files);
    const existingHash = computeExistingHash(absOutputDir);
    if (existingHash && existingHash === desiredHash) {
        return { changed: false, outputDir: absOutputDir, fileCount: files.length, hash: desiredHash };
    }
    const parentDir = node_path_1.default.dirname(absOutputDir);
    const tmpDir = node_path_1.default.join(parentDir, `.choiry-tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    node_fs_1.default.mkdirSync(tmpDir, { recursive: true });
    const writeInPlace = () => {
        node_fs_1.default.mkdirSync(absOutputDir, { recursive: true });
        const desiredRelPaths = new Set(files.map((f) => f.relativePath));
        // Delete files that are no longer generated.
        for (const abs of readAllFiles(absOutputDir)) {
            const rel = node_path_1.default.relative(absOutputDir, abs).replace(/\\/g, "/");
            if (!desiredRelPaths.has(rel)) {
                try {
                    node_fs_1.default.rmSync(abs, { force: true });
                }
                catch {
                    // ignore
                }
            }
        }
        // Write/update generated files (best-effort atomic per file).
        for (const f of files) {
            assertRelativePathSafe(f.relativePath);
            const absTarget = node_path_1.default.resolve(absOutputDir, f.relativePath);
            if (!absTarget.startsWith(absOutputDir))
                throw new Error(`Refusing to write outside output dir: ${f.relativePath}`);
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(absTarget), { recursive: true });
            const tmpFile = absTarget + `.choiry-tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
            node_fs_1.default.writeFileSync(tmpFile, f.content, { encoding: "utf8" });
            // On Windows, renaming over an existing file can fail; remove first.
            try {
                node_fs_1.default.rmSync(absTarget, { force: true });
            }
            catch {
                // ignore
            }
            node_fs_1.default.renameSync(tmpFile, absTarget);
        }
    };
    try {
        for (const f of files) {
            assertRelativePathSafe(f.relativePath);
            const abs = node_path_1.default.resolve(tmpDir, f.relativePath);
            if (!abs.startsWith(tmpDir))
                throw new Error(`Refusing to write outside temp dir: ${f.relativePath}`);
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(abs), { recursive: true });
            node_fs_1.default.writeFileSync(abs, f.content, { encoding: "utf8" });
        }
        const backupDir = node_path_1.default.join(parentDir, `.choiry-prev-${Date.now()}-${Math.random().toString(16).slice(2)}`);
        if (node_fs_1.default.existsSync(absOutputDir)) {
            try {
                node_fs_1.default.renameSync(absOutputDir, backupDir);
            }
            catch (e) {
                const err = e;
                if (err.code === "EPERM" || err.code === "EBUSY") {
                    // Likely Windows/VS Code file lock in the output directory.
                    // Fall back to per-file atomic writes.
                    writeInPlace();
                    if (node_fs_1.default.existsSync(tmpDir))
                        node_fs_1.default.rmSync(tmpDir, { recursive: true, force: true });
                    return { changed: true, outputDir: absOutputDir, fileCount: files.length, hash: desiredHash };
                }
                throw err;
            }
        }
        node_fs_1.default.renameSync(tmpDir, absOutputDir);
        if (node_fs_1.default.existsSync(backupDir)) {
            node_fs_1.default.rmSync(backupDir, { recursive: true, force: true });
        }
        return { changed: true, outputDir: absOutputDir, fileCount: files.length, hash: desiredHash };
    }
    catch (err) {
        // best-effort cleanup
        try {
            if (node_fs_1.default.existsSync(tmpDir))
                node_fs_1.default.rmSync(tmpDir, { recursive: true, force: true });
        }
        catch {
            // ignore
        }
        throw err;
    }
}
//# sourceMappingURL=writeOutput.js.map