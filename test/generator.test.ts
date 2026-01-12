import crypto from "node:crypto";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { analyzeSchema } from "../src/analyzer";
import { composeQuestions } from "../src/composer";
import { DiagnosticsCollector } from "../src/core/diagnostics";
import { getDialectMapper } from "../src/core/dialects";
import { generateOutputFiles } from "../src/generator";
import { prismaAdapter } from "../src/parser/adapters/prisma";
import { toIR } from "../src/parser/toIr";

function hash(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

describe("generator", () => {
  it("generates deterministic file set", async () => {
    const schemaPath = path.resolve(__dirname, "fixtures/prisma-basic/schema.prisma");

    const diagnostics = new DiagnosticsCollector();
    const raw = await prismaAdapter.parse([schemaPath]);

    const dialect = getDialectMapper("prisma");
    if (!dialect) throw new Error("missing prisma dialect mapper");

    const ir = analyzeSchema(toIR(raw, { dialect, diagnostics }));
    const composed = composeQuestions(ir, { maxLevel: 2, readOnly: true });

    const out = generateOutputFiles(ir, composed.plans);

    const summary = out.files
      .slice()
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath))
      .map((f) => ({
        path: f.relativePath,
        sha256: hash(f.content),
        hasBanner: f.relativePath.endsWith(".ts") ? f.content.includes("@generated") : true,
      }));

    expect(summary).toMatchSnapshot();
  });

  it("generates deterministic file set (raw-sql)", async () => {
    const schemaPath = path.resolve(__dirname, "fixtures/prisma-basic/schema.prisma");

    const diagnostics = new DiagnosticsCollector();
    const raw = await prismaAdapter.parse([schemaPath]);

    const dialect = getDialectMapper("prisma");
    if (!dialect) throw new Error("missing prisma dialect mapper");

    const ir = analyzeSchema(toIR(raw, { dialect, diagnostics }));
    const composed = composeQuestions(ir, { maxLevel: 2, readOnly: true });

    const out = generateOutputFiles(ir, composed.plans, { queryFormat: "raw-sql" });

    const summary = out.files
      .slice()
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath))
      .map((f) => ({
        path: f.relativePath,
        sha256: hash(f.content),
        hasBanner: f.relativePath.endsWith(".ts") ? f.content.includes("@generated") : true,
      }));

    expect(summary).toMatchSnapshot();
  });
});
