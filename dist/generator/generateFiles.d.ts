import type { ChoirySchemaIR } from "../core/ir";
import type { QueryPlan } from "../core/queryPlan";
export interface GeneratedFile {
    relativePath: string;
    content: string;
}
export interface GenerateFilesResult {
    files: GeneratedFile[];
    diagnosticsJson: unknown;
}
export declare function generateOutputFiles(schema: ChoirySchemaIR, plans: QueryPlan[]): GenerateFilesResult;
//# sourceMappingURL=generateFiles.d.ts.map