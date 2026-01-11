import type { GeneratedFile } from "./generateFiles";
export interface WriteOutputResult {
    changed: boolean;
    outputDir: string;
    fileCount: number;
    hash: string;
}
export declare function writeGeneratedOutput(outputDir: string, files: GeneratedFile[]): WriteOutputResult;
//# sourceMappingURL=writeOutput.d.ts.map