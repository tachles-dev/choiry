import type { DialectMapper } from "./dialects";
import type { DiagnosticsCollector } from "./diagnostics";
import { mapRawTypeToScalar } from "./mapType";

/**
 * Legacy compatibility shim.
 *
 * Prefer `mapRawTypeToScalar` + analyzer-based semantic tagging.
 */
export class TypeMapper {
  constructor(
    private readonly dialect: DialectMapper,
    private readonly diagnostics?: DiagnosticsCollector
  ) {}

  toScalar(rawType: string): string {
    const ctx = this.diagnostics ? { diagnostics: this.diagnostics } : {};
    return mapRawTypeToScalar(this.dialect, rawType, ctx).scalar;
  }
}