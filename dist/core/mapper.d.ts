import type { DialectMapper } from "./dialects";
import type { DiagnosticsCollector } from "./diagnostics";
/**
 * Legacy compatibility shim.
 *
 * Prefer `mapRawTypeToScalar` + analyzer-based semantic tagging.
 */
export declare class TypeMapper {
    private readonly dialect;
    private readonly diagnostics?;
    constructor(dialect: DialectMapper, diagnostics?: DiagnosticsCollector | undefined);
    toScalar(rawType: string): string;
}
//# sourceMappingURL=mapper.d.ts.map