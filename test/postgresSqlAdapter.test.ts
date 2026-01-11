import path from "node:path";
import { describe, expect, it } from "vitest";

import { postgresSqlAdapter } from "../src/parser/adapters/postgresSql";

describe("postgresSqlAdapter", () => {
  it("parses postgres-basic fixture", async () => {
    const sqlPath = path.resolve(__dirname, "fixtures/postgres-basic.sql");
    const out = await postgresSqlAdapter.parse([sqlPath]);

    expect(out.entities.map((e) => e.name)).toEqual(["orders", "users"]);
    expect(out.entities.find((e) => e.name === "users")?.primaryKey).toEqual(["id"]);

    const orders = out.entities.find((e) => e.name === "orders");
    expect(orders?.attributes.some((a) => a.name === "user_id")).toBe(true);

    expect(out.relationships).toEqual([
      {
        from: { entity: "orders", attribute: "user_id" },
        to: { entity: "users", attribute: "id" },
        onDelete: "CASCADE",
      },
    ]);
  });
});
