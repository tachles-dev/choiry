import { describe, expect, it } from "vitest";

import { DiagnosticsCollector } from "../src/core/diagnostics";
import { postgresDialect, prismaDialect } from "../src/core/dialects";
import { mapRawTypeToScalar } from "../src/core/mapType";

describe("dialects", () => {
  it("postgres maps known types deterministically", () => {
    const diagnostics = new DiagnosticsCollector();

    const a = mapRawTypeToScalar(postgresDialect, "VARCHAR(255)", {
      diagnostics,
      entity: "users",
      attribute: "email",
    });
    expect(a.scalar).toBe("string");
    expect(a.tsType).toBe("string");

    const b = mapRawTypeToScalar(postgresDialect, "timestamptz", {
      diagnostics,
      entity: "users",
      attribute: "created_at",
    });
    expect(b.scalar).toBe("datetime");
    expect(b.tsType).toBe("Date");

    expect(diagnostics.entries.length).toBe(0);
  });

  it("prisma maps known scalar types", () => {
    const diagnostics = new DiagnosticsCollector();

    const a = mapRawTypeToScalar(prismaDialect, "String?", {
      diagnostics,
      entity: "User",
      attribute: "name",
    });
    expect(a.scalar).toBe("string");

    const b = mapRawTypeToScalar(prismaDialect, "DateTime", {
      diagnostics,
      entity: "User",
      attribute: "createdAt",
    });
    expect(b.scalar).toBe("datetime");

    expect(diagnostics.entries.length).toBe(0);
  });

  it("unknown types become ScalarType 'unknown' and emit diagnostics", () => {
    const diagnostics = new DiagnosticsCollector();

    const r = mapRawTypeToScalar(postgresDialect, "geography(POINT,4326)", {
      diagnostics,
      entity: "places",
      attribute: "location",
    });

    expect(r.scalar).toBe("unknown");
    expect(diagnostics.entries.length).toBe(1);
    expect(diagnostics.entries[0]?.code).toBe("UNKNOWN_TYPE");
  });
});
