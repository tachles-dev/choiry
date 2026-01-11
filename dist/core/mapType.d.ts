import type { DialectMapper } from "./dialects";
import type { ScalarType } from "./ir";
import type { DiagnosticsCollector } from "./diagnostics";
export interface MapTypeContext {
    diagnostics?: DiagnosticsCollector;
    entity?: string;
    attribute?: string;
}
export declare function mapRawTypeToScalar(dialect: DialectMapper, rawType: string, ctx?: MapTypeContext): {
    normalized: string;
    scalar: ScalarType;
    tsType: string;
};
//# sourceMappingURL=mapType.d.ts.map