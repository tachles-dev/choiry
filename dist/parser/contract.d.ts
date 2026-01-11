export interface RawSchemaInput {
    entities: RawEntity[];
    relationships: RawRelationship[];
    enums?: RawEnum[];
}
export interface RawEnum {
    name: string;
    values: string[];
}
export interface RawEntity {
    name: string;
    schema?: string;
    attributes: RawAttribute[];
    primaryKey: string[];
    unique?: Array<{
        columns: string[];
    }>;
}
export interface RawAttribute {
    name: string;
    type: string;
    nullable: boolean;
    defaultValue?: string;
}
export interface RawRelationship {
    from: {
        entity: string;
        attribute: string;
    };
    to: {
        entity: string;
        attribute: string;
    };
    onDelete?: "CASCADE" | "SET_NULL" | "RESTRICT" | "NO_ACTION";
}
//# sourceMappingURL=contract.d.ts.map