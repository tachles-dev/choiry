import { describe, expect, it } from "vitest";

import { prismaAdapter } from "../src/parser/adapters/prisma";

describe("prismaAdapter", () => {
  it("parses the prisma basic fixture into RawSchemaInput", async () => {
    const input = await prismaAdapter.parse(["./test/fixtures/prisma-basic/schema.prisma"]);

    expect(input.entities.map((e) => e.name)).toEqual(["Order", "User"]);

    const user = input.entities.find((e) => e.name === "User");
    expect(user?.primaryKey).toEqual(["id"]);

    const rel = input.relationships.find(
      (r) => r.from.entity === "Order" && r.from.attribute === "userId"
    );
    expect(rel?.to.entity).toBe("User");
    expect(rel?.to.attribute).toBe("id");
    expect(rel?.onDelete).toBe("CASCADE");
  });
});
