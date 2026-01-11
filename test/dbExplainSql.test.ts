import path from "node:path";
import { describe, expect, it } from "vitest";

import { analyzeSchema } from "../src/analyzer";
import { composeQuestions } from "../src/composer";
import { DiagnosticsCollector } from "../src/core/diagnostics";
import { getDialectMapper } from "../src/core/dialects";
import { buildExplainQueriesForPlan } from "../src/validate";
import { prismaAdapter } from "../src/parser/adapters/prisma";
import { toIR } from "../src/parser/toIr";

describe("db-explain sql builder", () => {
  it("builds SELECT-only queries", async () => {
    const schemaPath = path.resolve(__dirname, "fixtures/prisma-basic/schema.prisma");

    const diagnostics = new DiagnosticsCollector();
    const raw = await prismaAdapter.parse([schemaPath]);

    const dialect = getDialectMapper("prisma");
    if (!dialect) throw new Error("missing prisma dialect mapper");

    const ir = analyzeSchema(toIR(raw, { dialect, diagnostics }));
    const composed = composeQuestions(ir, { maxLevel: 2, readOnly: true });

    const sqls = composed.plans
      .flatMap((p) => buildExplainQueriesForPlan(ir, p).map((q) => q.sql.trim().toLowerCase()));

    expect(sqls.length).toBeGreaterThan(0);
    for (const s of sqls) {
      expect(s.startsWith("select")).toBe(true);
      expect(s.includes("insert")).toBe(false);
      expect(s.includes("update")).toBe(false);
      expect(s.includes("delete")).toBe(false);
    }
  });
});
