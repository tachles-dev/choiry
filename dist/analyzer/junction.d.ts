import type { RelationIR, TableIR } from "../core/ir";
export interface JunctionDetectionOptions {
    maxExtraColumns: number;
}
export declare function detectManyToMany(tables: Map<string, TableIR>, fkRelations: RelationIR[], options?: JunctionDetectionOptions): RelationIR[];
//# sourceMappingURL=junction.d.ts.map