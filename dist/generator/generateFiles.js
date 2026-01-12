"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateOutputFiles = generateOutputFiles;
const node_path_1 = __importDefault(require("node:path"));
const ts_morph_1 = require("ts-morph");
const banner_1 = require("./banner");
const types_1 = require("./types");
function bannerComment() {
    return `/* ${banner_1.GENERATED_BANNER} */`;
}
function stableSortTables(schema) {
    return [...schema.tables.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
function quoteIdent(name) {
    return `"${name.replace(/\"/g, '""')}"`;
}
function sqlParamPlaceholder(dialect, index1) {
    // Default to '?' (SQLite/MySQL-ish). Postgres uses $1, $2...
    return dialect === "postgres" ? `$${index1}` : "?";
}
function plansByTable(plans) {
    const map = new Map();
    for (const p of plans) {
        const list = map.get(p.table) ?? [];
        list.push(p);
        map.set(p.table, list);
    }
    for (const [k, v] of map) {
        v.sort((a, b) => (a.kind + ":" + a.name).localeCompare(b.kind + ":" + b.name));
        map.set(k, v);
    }
    return map;
}
function writeTypesFile(project, schema, outputRoot, format) {
    const filePath = node_path_1.default.join(outputRoot, "types.ts");
    const sf = project.createSourceFile(filePath, "", { overwrite: true });
    sf.insertText(0, bannerComment() + "\n\n");
    // Enums
    const enums = [...schema.enums.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    for (const [enumName, values] of enums) {
        const typeName = enumName;
        sf.addTypeAlias({
            isExported: true,
            name: typeName,
            type: values.map((v) => JSON.stringify(v)).join(" | ") || "never",
        });
    }
    // Table row interfaces
    for (const [, table] of stableSortTables(schema)) {
        const ifaceName = (0, types_1.rowTypeName)(table);
        const props = table.columns
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => ({ name: c.name, type: (0, types_1.columnTsType)(c) }));
        sf.addInterface({
            isExported: true,
            name: ifaceName,
            properties: props,
        });
    }
    if (format === "kysely") {
        // DB interface for Kysely
        sf.addInterface({
            isExported: true,
            name: "DB",
            properties: stableSortTables(schema).map(([tableKey, table]) => ({
                name: JSON.stringify((0, types_1.kyselyTableKey)(tableKey, table)),
                type: (0, types_1.rowTypeName)(table),
            })),
        });
    }
    if (format === "raw-sql") {
        sf.addInterface({
            isExported: true,
            name: "SqlPrompt",
            properties: [
                { name: "sql", type: "string" },
                { name: "params", type: "readonly unknown[]" },
            ],
        });
        sf.addInterface({
            isExported: true,
            name: "SqlExecutor",
            properties: [
                {
                    name: "query",
                    type: "<T = unknown>(sql: string, params: readonly unknown[]) => Promise<T[]>",
                },
            ],
        });
    }
    sf.formatText({ indentSize: 2 });
}
function jsdocForPlan(p) {
    return `${p.description}\n\n@generated`; // stable minimal JSDoc
}
function writeQueriesForTableKysely(project, schema, tableKey, table, plans, outputRoot) {
    const fileBase = table.name.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
    const rel = node_path_1.default.posix.join("queries", `${fileBase}.ts`);
    const abs = node_path_1.default.join(outputRoot, rel);
    const sf = project.createSourceFile(abs, "", { overwrite: true });
    sf.insertText(0, bannerComment() + "\n\n");
    sf.addImportDeclaration({
        isTypeOnly: true,
        moduleSpecifier: "kysely",
        namedImports: ["Kysely"],
    });
    sf.addImportDeclaration({
        isTypeOnly: true,
        moduleSpecifier: "../types",
        namedImports: (() => {
            const current = (0, types_1.rowTypeName)(table);
            const related = plans
                .filter((p) => p.kind === "FIND_WITH_RELATION")
                .map((p) => {
                const childTableKey = p.meta?.childTable;
                if (!childTableKey)
                    return undefined;
                const child = schema.tables.get(childTableKey);
                return child ? (0, types_1.rowTypeName)(child) : undefined;
            })
                .filter((x) => Boolean(x));
            const uniq = Array.from(new Set([current, ...related])).sort((a, b) => a.localeCompare(b));
            return ["DB", ...uniq];
        })(),
    });
    // For SUM_OVER_TIME we need sql helper.
    if (plans.some((p) => p.kind === "SUM_OVER_TIME")) {
        sf.addImportDeclaration({
            isTypeOnly: false,
            moduleSpecifier: "kysely",
            namedImports: ["sql"],
        });
    }
    const tableNameLiteral = JSON.stringify((0, types_1.kyselyTableKey)(tableKey, table));
    const row = (0, types_1.rowTypeName)(table);
    const scalarCols = table.columns
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .filter((c) => c.scalarType !== "json");
    for (const p of plans) {
        const fnName = p.name;
        // all generated fns accept db first
        const dbParam = { name: "db", type: `Kysely<DB>` };
        // Params are represented as a single object param in our composer.
        const paramsParam = p.params[0]
            ? { name: "params", type: p.params[0].tsType, hasQuestionToken: p.params[0].optional }
            : undefined;
        const parameters = paramsParam ? [dbParam, paramsParam] : [dbParam];
        const returnType = `Promise<${p.returnTsType}>`;
        const statements = [];
        switch (p.kind) {
            case "FIND_BY_ID": {
                statements.push(`let q = db.selectFrom(${tableNameLiteral}).selectAll();`);
                for (const pk of table.primaryKey) {
                    statements.push(`q = q.where(${JSON.stringify(pk)}, "=", params.${pk});`);
                }
                statements.push("const row = await q.executeTakeFirst();");
                statements.push("return row ?? null;");
                break;
            }
            case "EXISTS": {
                statements.push(`let q = db.selectFrom(${tableNameLiteral}).select((eb) => eb.fn.countAll().as("count"));`);
                for (const pk of table.primaryKey) {
                    statements.push(`q = q.where(${JSON.stringify(pk)}, "=", params.${pk});`);
                }
                statements.push("const row = await q.executeTakeFirst();");
                statements.push("return Number(row?.count ?? 0) > 0;");
                break;
            }
            case "COUNT": {
                statements.push(`let q = db.selectFrom(${tableNameLiteral}).select((eb) => eb.fn.countAll().as("count"));`);
                for (const c of scalarCols) {
                    statements.push(`if (params?.where?.${c.name} !== undefined) q = q.where(${JSON.stringify(c.name)}, "=", params.where.${c.name});`);
                }
                statements.push("const row = await q.executeTakeFirst();");
                statements.push("return Number(row?.count ?? 0);");
                break;
            }
            case "FIND_MANY": {
                statements.push(`let q = db.selectFrom(${tableNameLiteral}).selectAll();`);
                for (const c of scalarCols) {
                    statements.push(`if (params?.where?.${c.name} !== undefined) q = q.where(${JSON.stringify(c.name)}, "=", params.where.${c.name});`);
                }
                statements.push(`if (params?.limit !== undefined) q = q.limit(params.limit);`);
                statements.push(`if (params?.offset !== undefined) q = q.offset(params.offset);`);
                statements.push("return await q.execute();");
                break;
            }
            case "LIST_RECENT": {
                const createdCol = table.columns.find((c) => c.semantic === "created_at")?.name ?? "created_at";
                statements.push(`const limit = params?.limit ?? 25;`);
                statements.push(`return await db.selectFrom(${tableNameLiteral}).selectAll().orderBy(${JSON.stringify(createdCol)}, "desc").limit(limit).execute();`);
                break;
            }
            case "COUNT_BY_STATUS": {
                const statusCol = p.meta?.statusColumn ?? table.columns.find((c) => c.semantic === "status")?.name;
                if (!statusCol) {
                    statements.push("return []; // no status column detected");
                    break;
                }
                statements.push(`const rows = await db.selectFrom(${tableNameLiteral}).select([${JSON.stringify(statusCol)}, (eb) => eb.fn.countAll().as("count")]).groupBy(${JSON.stringify(statusCol)}).execute();`);
                statements.push("return rows;");
                break;
            }
            case "SUM_OVER_TIME": {
                const amountCol = p.meta?.amountColumn;
                const timeCol = p.meta?.timeColumn;
                if (!amountCol || !timeCol) {
                    statements.push("return []; // missing amount/time meta");
                    break;
                }
                // Postgres-oriented date_trunc; still SELECT-only.
                statements.push(`const bucket = (params?.bucket ?? "month") as "day" | "week" | "month";`);
                statements.push(`const bucketExpr = sql<string>\`date_trunc(\${sql.lit(bucket)}, \${sql.ref(${JSON.stringify(timeCol)})})\`.as("bucket");`);
                statements.push(`const rows = await db
  .selectFrom(${tableNameLiteral})
  .select([
    bucketExpr,
    sql<number>\`sum(\${sql.ref(${JSON.stringify(amountCol)})})\`.as("sum"),
  ])
  .groupBy("bucket")
  .orderBy("bucket", "asc")
  .execute();`);
                statements.push("return rows;");
                break;
            }
            case "FIND_WITH_RELATION": {
                const childTableKey = p.meta?.childTable;
                const parentPk = p.meta?.parentPk;
                const childFk = p.meta?.childFk;
                if (!childTableKey || !parentPk || !childFk) {
                    statements.push("return null; // missing relation metadata");
                    break;
                }
                const childTable = schema.tables.get(childTableKey);
                const childTableNameLiteral = childTable
                    ? JSON.stringify((0, types_1.kyselyTableKey)(childTableKey, childTable))
                    : JSON.stringify(childTableKey);
                statements.push(`const parent = await db.selectFrom(${tableNameLiteral}).selectAll().where(${JSON.stringify(parentPk)}, "=", params.${parentPk}).executeTakeFirst();`);
                statements.push("if (!parent) return null;");
                statements.push(`const related = await db.selectFrom(${childTableNameLiteral}).selectAll().where(${JSON.stringify(childFk)}, "=", params.${parentPk}).execute();`);
                statements.push("return { parent, related }; ");
                break;
            }
        }
        sf.addFunction({
            isExported: true,
            name: fnName,
            isAsync: true,
            docs: [{ description: jsdocForPlan(p) }],
            parameters,
            returnType,
            statements,
        });
    }
    sf.formatText({ indentSize: 2 });
    return { importKey: fileBase, moduleRelPath: `./${fileBase}` };
}
function writeQueriesForTableRawSql(project, schema, tableKey, table, plans, outputRoot) {
    const fileBase = table.name.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
    const rel = node_path_1.default.posix.join("queries", `${fileBase}.ts`);
    const abs = node_path_1.default.join(outputRoot, rel);
    const sf = project.createSourceFile(abs, "", { overwrite: true });
    sf.insertText(0, bannerComment() + "\n\n");
    sf.addImportDeclaration({
        isTypeOnly: true,
        moduleSpecifier: "../types",
        namedImports: (() => {
            const current = (0, types_1.rowTypeName)(table);
            const related = plans
                .filter((p) => p.kind === "FIND_WITH_RELATION")
                .map((p) => {
                const childTableKey = p.meta?.childTable;
                if (!childTableKey)
                    return undefined;
                const child = schema.tables.get(childTableKey);
                return child ? (0, types_1.rowTypeName)(child) : undefined;
            })
                .filter((x) => Boolean(x));
            const uniq = Array.from(new Set(["SqlExecutor", "SqlPrompt", current, ...related])).sort((a, b) => a.localeCompare(b));
            return uniq;
        })(),
    });
    const tableName = (0, types_1.kyselyTableKey)(tableKey, table);
    const qTable = quoteIdent(tableName);
    const scalarCols = table.columns
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .filter((c) => c.scalarType !== "json");
    for (const p of plans) {
        const fnName = p.name;
        const promptFnName = `${fnName}Prompt`;
        const promptsFnName = `${fnName}Prompts`;
        const dbParam = { name: "db", type: `SqlExecutor` };
        const paramsParam = p.params[0]
            ? { name: "params", type: p.params[0].tsType, hasQuestionToken: p.params[0].optional }
            : undefined;
        const promptParameters = paramsParam ? [paramsParam] : [];
        const execParameters = paramsParam ? [dbParam, paramsParam] : [dbParam];
        const execReturnType = `Promise<${p.returnTsType}>`;
        const promptStatements = [];
        const execStatements = [];
        switch (p.kind) {
            case "FIND_BY_ID": {
                const whereParts = [];
                const binds = [];
                let paramIndex = 0;
                for (const pk of table.primaryKey) {
                    paramIndex++;
                    whereParts.push(`${quoteIdent(pk)} = ${sqlParamPlaceholder(schema.dialect, paramIndex)}`);
                    binds.push(`params.${pk}`);
                }
                promptStatements.push(`return { sql: ${JSON.stringify(`SELECT * FROM ${qTable} WHERE ${whereParts.join(" AND ")}`)}, params: [${binds.join(", ")}] };`);
                execStatements.push(`const prompt = ${promptFnName}(params);`);
                execStatements.push(`const rows = await db.query<${(0, types_1.rowTypeName)(table)}>(prompt.sql, prompt.params);`);
                execStatements.push(`return rows[0] ?? null;`);
                break;
            }
            case "EXISTS": {
                const whereParts = [];
                const binds = [];
                let paramIndex = 0;
                for (const pk of table.primaryKey) {
                    paramIndex++;
                    whereParts.push(`${quoteIdent(pk)} = ${sqlParamPlaceholder(schema.dialect, paramIndex)}`);
                    binds.push(`params.${pk}`);
                }
                promptStatements.push(`return { sql: ${JSON.stringify(`SELECT count(*) as ${quoteIdent("count")} FROM ${qTable} WHERE ${whereParts.join(" AND ")}`)}, params: [${binds.join(", ")}] };`);
                execStatements.push(`const prompt = ${promptFnName}(params);`);
                execStatements.push(`const rows = await db.query<{ count: unknown }>(prompt.sql, prompt.params);`);
                execStatements.push(`return Number(rows[0]?.count ?? 0) > 0;`);
                break;
            }
            case "COUNT": {
                promptStatements.push(`const where: string[] = [];`);
                promptStatements.push(`const paramsArr: unknown[] = [];`);
                for (const c of scalarCols) {
                    if (schema.dialect === "postgres") {
                        promptStatements.push(`if (params?.where?.${c.name} !== undefined) { paramsArr.push(params.where.${c.name}); where.push(${JSON.stringify(`${quoteIdent(c.name)} = $`)} + String(paramsArr.length)); }`);
                    }
                    else {
                        promptStatements.push(`if (params?.where?.${c.name} !== undefined) { paramsArr.push(params.where.${c.name}); where.push(${JSON.stringify(`${quoteIdent(c.name)} = ?`)}); }`);
                    }
                }
                promptStatements.push(`const sql = ${JSON.stringify(`SELECT count(*) as ${quoteIdent("count")} FROM ${qTable}`)} + (where.length ? ${JSON.stringify(" WHERE ")} + where.join(${JSON.stringify(" AND ")}) : "");`);
                promptStatements.push(`return { sql, params: paramsArr };`);
                execStatements.push(`const prompt = ${promptFnName}(params);`);
                execStatements.push(`const rows = await db.query<{ count: unknown }>(prompt.sql, prompt.params);`);
                execStatements.push(`return Number(rows[0]?.count ?? 0);`);
                break;
            }
            case "FIND_MANY": {
                promptStatements.push(`const where: string[] = [];`);
                promptStatements.push(`const paramsArr: unknown[] = [];`);
                for (const c of scalarCols) {
                    if (schema.dialect === "postgres") {
                        promptStatements.push(`if (params?.where?.${c.name} !== undefined) { paramsArr.push(params.where.${c.name}); where.push(${JSON.stringify(`${quoteIdent(c.name)} = $`)} + String(paramsArr.length)); }`);
                    }
                    else {
                        promptStatements.push(`if (params?.where?.${c.name} !== undefined) { paramsArr.push(params.where.${c.name}); where.push(${JSON.stringify(`${quoteIdent(c.name)} = ?`)}); }`);
                    }
                }
                promptStatements.push(`let sql = ${JSON.stringify(`SELECT * FROM ${qTable}`)} + (where.length ? ${JSON.stringify(" WHERE ")} + where.join(${JSON.stringify(" AND ")}) : "");`);
                if (schema.dialect === "postgres") {
                    promptStatements.push(`if (params?.limit !== undefined) { paramsArr.push(params.limit); sql += ${JSON.stringify(" LIMIT $")} + String(paramsArr.length); }`);
                    promptStatements.push(`if (params?.offset !== undefined) { paramsArr.push(params.offset); sql += ${JSON.stringify(" OFFSET $")} + String(paramsArr.length); }`);
                }
                else {
                    promptStatements.push(`if (params?.limit !== undefined) { paramsArr.push(params.limit); sql += ${JSON.stringify(" LIMIT ?")}; }`);
                    promptStatements.push(`if (params?.offset !== undefined) { paramsArr.push(params.offset); sql += ${JSON.stringify(" OFFSET ?")}; }`);
                }
                promptStatements.push(`return { sql, params: paramsArr };`);
                execStatements.push(`const prompt = ${promptFnName}(params);`);
                execStatements.push(`return await db.query<${(0, types_1.rowTypeName)(table)}>(prompt.sql, prompt.params);`);
                break;
            }
            case "LIST_RECENT": {
                const createdCol = table.columns.find((c) => c.semantic === "created_at")?.name ?? "created_at";
                const orderBy = `${quoteIdent(createdCol)} DESC`;
                const limitPh = schema.dialect === "postgres" ? "$1" : "?";
                promptStatements.push(`const limit = params?.limit ?? 25;`);
                promptStatements.push(`return { sql: ${JSON.stringify(`SELECT * FROM ${qTable} ORDER BY ${orderBy} LIMIT ${limitPh}`)}, params: [limit] };`);
                execStatements.push(`const prompt = ${promptFnName}(params);`);
                execStatements.push(`return await db.query<${(0, types_1.rowTypeName)(table)}>(prompt.sql, prompt.params);`);
                break;
            }
            case "COUNT_BY_STATUS": {
                const statusCol = p.meta?.statusColumn ?? table.columns.find((c) => c.semantic === "status")?.name;
                if (!statusCol) {
                    promptStatements.push(`return { sql: "", params: [] }; // no status column detected`);
                    execStatements.push(`return []; // no status column detected`);
                    break;
                }
                promptStatements.push(`return { sql: ${JSON.stringify(`SELECT ${quoteIdent(statusCol)}, count(*) as ${quoteIdent("count")} FROM ${qTable} GROUP BY ${quoteIdent(statusCol)}`)}, params: [] };`);
                execStatements.push(`const prompt = ${promptFnName}();`);
                execStatements.push(`return await db.query(prompt.sql, prompt.params);`);
                break;
            }
            case "SUM_OVER_TIME": {
                const amountCol = p.meta?.amountColumn;
                const timeCol = p.meta?.timeColumn;
                if (!amountCol || !timeCol) {
                    promptStatements.push(`return { sql: "", params: [] }; // missing amount/time meta`);
                    execStatements.push(`return []; // missing amount/time meta`);
                    break;
                }
                if (schema.dialect !== "postgres") {
                    promptStatements.push(`return { sql: "", params: [] }; // only implemented for postgres in raw-sql mode`);
                    execStatements.push(`return []; // SUM_OVER_TIME is only implemented for postgres in raw-sql mode`);
                    break;
                }
                promptStatements.push(`const bucket = (params?.bucket ?? "month") as "day" | "week" | "month";`);
                promptStatements.push(`return { sql: ${JSON.stringify(`SELECT date_trunc($1, ${quoteIdent(timeCol)}) as ${quoteIdent("bucket")}, sum(${quoteIdent(amountCol)}) as ${quoteIdent("sum")} FROM ${qTable} GROUP BY ${quoteIdent("bucket")} ORDER BY ${quoteIdent("bucket")} ASC`)}, params: [bucket] };`);
                execStatements.push(`const prompt = ${promptFnName}(params);`);
                execStatements.push(`return await db.query(prompt.sql, prompt.params);`);
                break;
            }
            case "FIND_WITH_RELATION": {
                const childTableKey = p.meta?.childTable;
                const parentPk = p.meta?.parentPk;
                const childFk = p.meta?.childFk;
                if (!childTableKey || !parentPk || !childFk) {
                    execStatements.push("return null; // missing relation metadata");
                    break;
                }
                const childTable = schema.tables.get(childTableKey);
                const childTableName = childTable ? (0, types_1.kyselyTableKey)(childTableKey, childTable) : childTableKey;
                const qChild = quoteIdent(childTableName);
                const parentWhere = `${quoteIdent(parentPk)} = ${sqlParamPlaceholder(schema.dialect, 1)}`;
                const childWhere = `${quoteIdent(childFk)} = ${sqlParamPlaceholder(schema.dialect, 1)}`;
                // Prompts helper (2 statements)
                sf.addFunction({
                    isExported: true,
                    name: promptsFnName,
                    isAsync: false,
                    docs: [{ description: jsdocForPlan(p) }],
                    parameters: paramsParam ? [paramsParam] : [],
                    returnType: "{ parent: SqlPrompt; related: SqlPrompt }",
                    statements: [
                        `return {`,
                        `  parent: { sql: ${JSON.stringify(`SELECT * FROM ${qTable} WHERE ${parentWhere}`)}, params: [params.${parentPk}] },`,
                        `  related: { sql: ${JSON.stringify(`SELECT * FROM ${qChild} WHERE ${childWhere}`)}, params: [params.${parentPk}] },`,
                        `};`,
                    ],
                });
                const childRowType = childTable ? (0, types_1.rowTypeName)(childTable) : "unknown";
                execStatements.push(`const prompts = ${promptsFnName}(params);`);
                execStatements.push(`const parentRows = await db.query<${(0, types_1.rowTypeName)(table)}>(prompts.parent.sql, prompts.parent.params);`);
                execStatements.push(`const parent = parentRows[0];`);
                execStatements.push(`if (!parent) return null;`);
                execStatements.push(`const related = await db.query<${childRowType}>(prompts.related.sql, prompts.related.params);`);
                execStatements.push(`return { parent, related };`);
                break;
            }
        }
        // Prompt function (single-statement plans)
        if (p.kind !== "FIND_WITH_RELATION") {
            sf.addFunction({
                isExported: true,
                name: promptFnName,
                isAsync: false,
                docs: [{ description: jsdocForPlan(p) }],
                parameters: promptParameters,
                returnType: "SqlPrompt",
                statements: promptStatements.length ? promptStatements : ["return { sql: \"\", params: [] };"],
            });
        }
        // Executor function
        sf.addFunction({
            isExported: true,
            name: fnName,
            isAsync: true,
            docs: [{ description: jsdocForPlan(p) }],
            parameters: execParameters,
            returnType: execReturnType,
            statements: execStatements,
        });
    }
    sf.formatText({ indentSize: 2 });
    return { importKey: fileBase, moduleRelPath: `./${fileBase}` };
}
function writeQueriesIndex(project, schema, plans, outputRoot) {
    const abs = node_path_1.default.join(outputRoot, "queries", "index.ts");
    const sf = project.createSourceFile(abs, "", { overwrite: true });
    sf.insertText(0, bannerComment() + "\n\n");
    const byTable = plansByTable(plans);
    const imports = [];
    for (const [tableKey, table] of stableSortTables(schema)) {
        const plansForTable = byTable.get(tableKey) ?? [];
        if (plansForTable.length === 0)
            continue;
        const fileBase = table.name.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
        imports.push({ ns: fileBase, spec: `./${fileBase}` });
    }
    for (const imp of imports) {
        sf.addImportDeclaration({
            moduleSpecifier: imp.spec,
            namespaceImport: imp.ns,
        });
    }
    sf.addStatements([
        `export { ${imports.map((i) => i.ns).join(", ")} };`,
        `export const queries = { ${imports.map((i) => i.ns).join(", ")} } as const;`,
    ]);
    sf.formatText({ indentSize: 2 });
}
function writeRootIndex(project, outputRoot) {
    const abs = node_path_1.default.join(outputRoot, "index.ts");
    const sf = project.createSourceFile(abs, "", { overwrite: true });
    sf.insertText(0, bannerComment() + "\n\n");
    sf.addExportDeclaration({
        moduleSpecifier: "./types",
    });
    sf.addExportDeclaration({
        moduleSpecifier: "./queries",
        namedExports: ["queries"],
    });
    sf.formatText({ indentSize: 2 });
}
function generateOutputFiles(schema, plans, options) {
    const project = new ts_morph_1.Project({
        useInMemoryFileSystem: true,
        manipulationSettings: {
            quoteKind: ts_morph_1.QuoteKind.Double,
        },
        compilerOptions: {
            target: ts_morph_1.ScriptTarget.ES2022,
        },
    });
    const outputRoot = "/out";
    const format = options?.queryFormat ?? "kysely";
    writeTypesFile(project, schema, outputRoot, format);
    const byTable = plansByTable(plans);
    for (const [tableKey, table] of stableSortTables(schema)) {
        const plansForTable = byTable.get(tableKey) ?? [];
        if (plansForTable.length === 0)
            continue;
        switch (format) {
            case "kysely":
                writeQueriesForTableKysely(project, schema, tableKey, table, plansForTable, outputRoot);
                break;
            case "raw-sql":
                writeQueriesForTableRawSql(project, schema, tableKey, table, plansForTable, outputRoot);
                break;
            case "prisma":
                throw new Error("queryFormat 'prisma' is not implemented yet");
        }
    }
    writeQueriesIndex(project, schema, plans, outputRoot);
    writeRootIndex(project, outputRoot);
    const sourceFiles = project
        .getSourceFiles()
        .filter((sf) => sf.getFilePath().startsWith(outputRoot))
        .sort((a, b) => a.getFilePath().localeCompare(b.getFilePath()));
    const files = sourceFiles.map((sf) => ({
        relativePath: sf.getFilePath().slice(outputRoot.length + 1).replace(/\\/g, "/"),
        content: sf.getFullText(),
    }));
    const diagnosticsJson = {
        banner: banner_1.GENERATED_BANNER,
        dialect: schema.dialect,
        tables: [...schema.tables.keys()],
        relations: schema.relations,
        planCount: plans.length,
        generatedFiles: files.map((f) => f.relativePath),
    };
    files.push({
        relativePath: "diagnostics.json",
        content: JSON.stringify(diagnosticsJson, null, 2) + "\n",
    });
    return { files, diagnosticsJson };
}
//# sourceMappingURL=generateFiles.js.map