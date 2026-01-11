import type { ChoirySchemaIR } from "../core/ir";
import type { Diagnostic } from "../core/diagnostics";
import type { QueryPlan } from "../core/queryPlan";
export interface ValidationIssue {
    level: "warn" | "error";
    code: string;
    message: string;
    meta?: Record<string, string>;
}
export interface ValidateIrOnlyResult {
    ok: boolean;
    errors: ValidationIssue[];
    warnings: ValidationIssue[];
}
export declare function validateIrOnly(schema: ChoirySchemaIR, plans: QueryPlan[], diagnostics: Diagnostic[]): ValidateIrOnlyResult;
//# sourceMappingURL=validate.d.ts.map