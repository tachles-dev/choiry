import { describe, expect, it } from "vitest";

import { DiagnosticsCollector } from "../src/core/diagnostics";
import { prismaDialect } from "../src/core/dialects";
import { prismaAdapter } from "../src/parser/adapters/prisma";
import { toIR } from "../src/parser/toIr";

describe("toIR", () => {
  it("converts prisma fixture to IR and attaches FK references", async () => {
    const raw = await prismaAdapter.parse(["./test/fixtures/prisma-basic/schema.prisma"]);
    const diagnostics = new DiagnosticsCollector();

    const ir = toIR(raw, { dialect: prismaDialect, diagnostics });

    const order = ir.tables.get("Order");
    expect(order).toBeTruthy();

    const userId = order!.columns.find((c) => c.name === "userId");
    expect(userId?.references?.table).toBe("User");
    expect(userId?.references?.column).toBe("id");

    // No unknown types in the fixture
    expect(diagnostics.entries.length).toBe(0);
  });
});
