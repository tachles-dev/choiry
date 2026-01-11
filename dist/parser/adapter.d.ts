import type { RawSchemaInput } from "./contract";
export interface SchemaAdapter {
    name: string;
    filePatterns: string[];
    parse(paths: string[]): Promise<RawSchemaInput>;
}
//# sourceMappingURL=adapter.d.ts.map