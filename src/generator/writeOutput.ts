import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { GeneratedFile } from "./generateFiles";

export interface WriteOutputResult {
  changed: boolean;
  outputDir: string;
  fileCount: number;
  hash: string;
}

function assertRelativePathSafe(rel: string): void {
  if (rel.startsWith("/") || rel.startsWith("\\")) throw new Error(`Invalid output path: ${rel}`);
  if (rel.includes(".." + path.posix.sep) || rel.includes(".." + path.win32.sep) || rel === "..") {
    throw new Error(`Path traversal detected in output path: ${rel}`);
  }
}

function stableHash(files: GeneratedFile[]): string {
  const h = crypto.createHash("sha256");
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

function readAllFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (d: string) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, ent.name);
      if (ent.isDirectory()) walk(abs);
      else out.push(abs);
    }
  };
  walk(dir);
  return out;
}

function computeExistingHash(outputDir: string): string | null {
  if (!fs.existsSync(outputDir)) return null;
  const files = readAllFiles(outputDir)
    .map((abs) => path.relative(outputDir, abs).replace(/\\/g, "/"))
    .sort((a, b) => a.localeCompare(b));

  const h = crypto.createHash("sha256");
  for (const rel of files) {
    const abs = path.join(outputDir, rel);
    h.update(rel);
    h.update("\0");
    h.update(fs.readFileSync(abs));
    h.update("\0\0");
  }
  return h.digest("hex");
}

export function writeGeneratedOutput(outputDir: string, files: GeneratedFile[]): WriteOutputResult {
  const absOutputDir = path.resolve(process.cwd(), outputDir);

  if (!absOutputDir || absOutputDir.length < 3) {
    throw new Error(`Refusing to write to suspicious output dir: ${absOutputDir}`);
  }

  const desiredHash = stableHash(files);
  const existingHash = computeExistingHash(absOutputDir);

  if (existingHash && existingHash === desiredHash) {
    return { changed: false, outputDir: absOutputDir, fileCount: files.length, hash: desiredHash };
  }

  const parentDir = path.dirname(absOutputDir);
  const tmpDir = path.join(
    parentDir,
    `.choiry-tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`
  );

  fs.mkdirSync(tmpDir, { recursive: true });

  const writeInPlace = (): void => {
    fs.mkdirSync(absOutputDir, { recursive: true });

    const desiredRelPaths = new Set(files.map((f) => f.relativePath));

    // Delete files that are no longer generated.
    for (const abs of readAllFiles(absOutputDir)) {
      const rel = path.relative(absOutputDir, abs).replace(/\\/g, "/");
      if (!desiredRelPaths.has(rel)) {
        try {
          fs.rmSync(abs, { force: true });
        } catch {
          // ignore
        }
      }
    }

    // Write/update generated files (best-effort atomic per file).
    for (const f of files) {
      assertRelativePathSafe(f.relativePath);
      const absTarget = path.resolve(absOutputDir, f.relativePath);
      if (!absTarget.startsWith(absOutputDir)) throw new Error(`Refusing to write outside output dir: ${f.relativePath}`);
      fs.mkdirSync(path.dirname(absTarget), { recursive: true });

      const tmpFile = absTarget + `.choiry-tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      fs.writeFileSync(tmpFile, f.content, { encoding: "utf8" });

      // On Windows, renaming over an existing file can fail; remove first.
      try {
        fs.rmSync(absTarget, { force: true });
      } catch {
        // ignore
      }
      fs.renameSync(tmpFile, absTarget);
    }
  };

  try {
    for (const f of files) {
      assertRelativePathSafe(f.relativePath);
      const abs = path.resolve(tmpDir, f.relativePath);
      if (!abs.startsWith(tmpDir)) throw new Error(`Refusing to write outside temp dir: ${f.relativePath}`);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, f.content, { encoding: "utf8" });
    }

    const backupDir = path.join(parentDir, `.choiry-prev-${Date.now()}-${Math.random().toString(16).slice(2)}`);

    if (fs.existsSync(absOutputDir)) {
      try {
        fs.renameSync(absOutputDir, backupDir);
      } catch (e) {
        const err = e as NodeJS.ErrnoException;
        if (err.code === "EPERM" || err.code === "EBUSY") {
          // Likely Windows/VS Code file lock in the output directory.
          // Fall back to per-file atomic writes.
          writeInPlace();
          if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
          return { changed: true, outputDir: absOutputDir, fileCount: files.length, hash: desiredHash };
        }
        throw err;
      }
    }

    fs.renameSync(tmpDir, absOutputDir);

    if (fs.existsSync(backupDir)) {
      fs.rmSync(backupDir, { recursive: true, force: true });
    }

    return { changed: true, outputDir: absOutputDir, fileCount: files.length, hash: desiredHash };
  } catch (err) {
    // best-effort cleanup
    try {
      if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    throw err;
  }
}
