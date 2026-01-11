export type ScalarType = "string" | "integer" | "float" | "boolean" | "datetime" | "json" | "uuid" | "enum" | "unknown";
export type SemanticTag = "pk" | "fk" | "created_at" | "updated_at" | "deleted_at" | "currency" | "email" | "status" | "quantity" | "percentage" | "none";
export interface ColumnIR {
    name: string;
    originalType: string;
    scalarType: ScalarType;
    nullable: boolean;
    hasDefault: boolean;
    semantic: SemanticTag;
    enumValues?: string[];
    references?: {
        table: string;
        column: string;
        onDelete?: "CASCADE" | "SET_NULL" | "RESTRICT" | "NO_ACTION";
    };
}
export interface TableIR {
    name: string;
    schema?: string;
    columns: ColumnIR[];
    primaryKey: string[];
    unique: Array<{
        columns: string[];
    }>;
}
export interface RelationIR {
    name: string;
    type: "ONE_TO_ONE" | "ONE_TO_MANY" | "MANY_TO_ONE" | "MANY_TO_MANY";
    from: {
        table: string;
        column: string;
    };
    to: {
        table: string;
        column: string;
    };
    through?: string;
}
export interface ChoirySchemaIR {
    dialect: string;
    tables: Map<string, TableIR>;
    relations: RelationIR[];
    enums: Map<string, string[]>;
}
//# sourceMappingURL=ir.d.ts.map