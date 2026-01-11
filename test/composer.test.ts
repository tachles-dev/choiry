import { describe, expect, it } from "vitest";

import { analyzeSchema } from "../src/analyzer";
import { composeQuestions } from "../src/composer";
import { DiagnosticsCollector } from "../src/core/diagnostics";
import { prismaDialect } from "../src/core/dialects";
import { prismaAdapter } from "../src/parser/adapters/prisma";
import { toIR } from "../src/parser/toIr";

describe("composer", () => {
  it("generates Level 1–2 read-only QueryPlans for prisma fixture", async () => {
    const raw = await prismaAdapter.parse(["./test/fixtures/prisma-basic/schema.prisma"]);
    const diagnostics = new DiagnosticsCollector();
    const ir = analyzeSchema(toIR(raw, { dialect: prismaDialect, diagnostics }));

    expect(diagnostics.entries).toEqual([]);

    const { plans } = composeQuestions(ir, { maxLevel: 2, readOnly: true });

    // Deterministic plan ordering + catalog coverage.
    expect(plans.map((p) => `${p.table}:${p.kind}:${p.name}`)).toMatchSnapshot();

    // Ensure no write kinds exist in MVP.
    const writeLike = plans.filter((p) => /INSERT|UPDATE|DELETE|WRITE/i.test(p.kind));
    expect(writeLike).toEqual([]);

    // Spot check: findById for both tables
    const findByIdPlans = plans.filter((p) => p.kind === "FIND_BY_ID");
    expect(findByIdPlans.length).toBeGreaterThanOrEqual(2);
  });
});
