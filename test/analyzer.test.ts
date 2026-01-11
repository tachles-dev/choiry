import { describe, expect, it } from "vitest";

import { analyzeSchema } from "../src/analyzer";
import { DiagnosticsCollector } from "../src/core/diagnostics";
import { prismaDialect } from "../src/core/dialects";
import { prismaAdapter } from "../src/parser/adapters/prisma";
import { toIR } from "../src/parser/toIr";

describe("analyzer", () => {
  it("applies semantic tags and derives relations for prisma fixture", async () => {
    const raw = await prismaAdapter.parse(["./test/fixtures/prisma-basic/schema.prisma"]);
    const diagnostics = new DiagnosticsCollector();
    const ir = analyzeSchema(toIR(raw, { dialect: prismaDialect, diagnostics }));

    expect(diagnostics.entries).toEqual([]);

    const user = ir.tables.get("User");
    const order = ir.tables.get("Order");
    expect(user).toBeTruthy();
    expect(order).toBeTruthy();

    // semantic tagging basics
    expect(user!.columns.find((c) => c.name === "id")?.semantic).toBe("pk");
    expect(order!.columns.find((c) => c.name === "userId")?.semantic).toBe("fk");

    // derived relations should include child->parent and parent->children
    const names = ir.relations.map((r) => r.name);
    expect(names).toMatchSnapshot();
  });
});
