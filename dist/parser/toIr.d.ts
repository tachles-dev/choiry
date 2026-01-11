import type { DialectMapper } from "../core/dialects";
import type { DiagnosticsCollector } from "../core/diagnostics";
import type { ChoirySchemaIR } from "../core/ir";
import type { RawSchemaInput } from "./contract";
export interface ToIrOptions {
    dialect: DialectMapper;
    dialectName?: string;
    diagnostics?: DiagnosticsCollector;
}
export declare function toIR(input: RawSchemaInput, options: ToIrOptions): ChoirySchemaIR;
//# sourceMappingURL=toIr.d.ts.map