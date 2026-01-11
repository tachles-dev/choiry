import fg from "fast-glob";
import fs from "node:fs";

export async function expandPaths(patterns: string[]): Promise<string[]> {
  if (patterns.length === 0) return [];

  const literals: string[] = [];
  const globs: string[] = [];

  for (const p of patterns) {
    const pat = p.trim();
    if (!pat) continue;

    const hasGlobChars = /[*?\[\]{}!]/.test(pat);
    if (!hasGlobChars) {
      if (fs.existsSync(pat)) literals.push(pat);
      continue;
    }

    // fast-glob works more reliably with forward slashes, even on Windows.
    globs.push(pat.replace(/\\/g, "/"));
  }

  const found =
    globs.length > 0
      ? await fg(globs, {
          cwd: process.cwd(),
          onlyFiles: true,
          unique: true,
          dot: true,
          followSymbolicLinks: true,
        })
      : [];

  return [...new Set([...literals, ...found])].sort((a, b) => a.localeCompare(b));
}
