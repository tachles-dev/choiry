import type { ScalarType } from "../ir";
export interface DialectMapper {
    name: string;
    normalize(rawType: string): string;
    toScalar(normalized: string): ScalarType;
    toTypeScript(scalar: ScalarType): string;
}
//# sourceMappingURL=types.d.ts.map