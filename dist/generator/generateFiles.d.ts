import type { ChoirySchemaIR } from "../core/ir";
import type { QueryPlan } from "../core/queryPlan";
import type { QueryFormat } from "../config/types";
export interface GeneratedFile {
    relativePath: string;
    content: string;
}
export interface GenerateFilesResult {
    files: GeneratedFile[];
    diagnosticsJson: unknown;
}
export declare function generateOutputFiles(schema: ChoirySchemaIR, plans: QueryPlan[], options?: {
    queryFormat?: QueryFormat;
}): GenerateFilesResult;
//# sourceMappingURL=generateFiles.d.ts.map