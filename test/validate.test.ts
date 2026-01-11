import path from "node:path";
import { describe, expect, it } from "vitest";

import { analyzeSchema } from "../src/analyzer";
import { composeQuestions } from "../src/composer";
import { DiagnosticsCollector } from "../src/core/diagnostics";
import { getDialectMapper } from "../src/core/dialects";
import { prismaAdapter } from "../src/parser/adapters/prisma";
import { toIR } from "../src/parser/toIr";
import { validateIrOnly } from "../src/validate";

describe("validate (ir-only)", () => {
  it("returns ok for prisma-basic fixture", async () => {
    const schemaPath = path.resolve(__dirname, "fixtures/prisma-basic/schema.prisma");

    const diagnostics = new DiagnosticsCollector();
    const raw = await prismaAdapter.parse([schemaPath]);

    const dialect = getDialectMapper("prisma");
    if (!dialect) throw new Error("missing prisma dialect mapper");

    const ir = analyzeSchema(toIR(raw, { dialect, diagnostics }));
    const composed = composeQuestions(ir, { maxLevel: 2, readOnly: true });

    const result = validateIrOnly(ir, composed.plans, diagnostics.entries);

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("fails on unknown scalar types", () => {
    const result = validateIrOnly(
      {
        dialect: "postgres",
        tables: new Map([
          [
            "public.bad",
            {
              name: "bad",
              schema: "public",
              columns: [
                {
                  name: "mystery",
                  originalType: "weird",
                  scalarType: "unknown",
                  nullable: false,
                  hasDefault: false,
                  semantic: "none",
                },
              ],
              primaryKey: [],
              unique: [],
            },
          ],
        ]),
        relations: [],
        enums: new Map(),
      },
      [],
      []
    );

    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.code)).toContain("UNKNOWN_SCALAR_TYPE");
  });
});
