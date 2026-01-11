import type { DialectMapper } from "./dialects";
import type { ScalarType } from "./ir";
import type { DiagnosticsCollector } from "./diagnostics";

export interface MapTypeContext {
  diagnostics?: DiagnosticsCollector;
  entity?: string;
  attribute?: string;
}

export function mapRawTypeToScalar(
  dialect: DialectMapper,
  rawType: string,
  ctx: MapTypeContext = {}
): { normalized: string; scalar: ScalarType; tsType: string } {
  const normalized = dialect.normalize(rawType);
  const scalar = dialect.toScalar(normalized);

  if (scalar === "unknown") {
    ctx.diagnostics?.add({
      level: "warn",
      code: "UNKNOWN_TYPE",
      message: `Unknown type '${rawType}' (normalized '${normalized}') for ${ctx.entity ?? "<unknown entity>"}.${ctx.attribute ?? "<unknown attribute>"}`,
      meta: {
        rawType,
        normalized,
        entity: ctx.entity ?? "",
        attribute: ctx.attribute ?? "",
        dialect: dialect.name,
      },
    });
  }

  return { normalized, scalar, tsType: dialect.toTypeScript(scalar) };
}
