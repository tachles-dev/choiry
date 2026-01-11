import type { ChoirySchemaIR } from "../core/ir";
export interface AnalyzeOptions {
    junction?: {
        maxExtraColumns: number;
    };
}
export declare function analyzeSchema(ir: ChoirySchemaIR, options?: AnalyzeOptions): ChoirySchemaIR;
//# sourceMappingURL=analyze.d.ts.map