import path from "node:path";
import { Project, QuoteKind, ScriptTarget } from "ts-morph";

import type { ChoirySchemaIR, TableIR } from "../core/ir";
import type { QueryPlan } from "../core/queryPlan";

import { GENERATED_BANNER } from "./banner";
import { columnTsType, kyselyTableKey, rowTypeName } from "./types";

export interface GeneratedFile {
  relativePath: string;
  content: string;
}

export interface GenerateFilesResult {
  files: GeneratedFile[];
  diagnosticsJson: unknown;
}

function bannerComment(): string {
  return `/* ${GENERATED_BANNER} */`;
}

function stableSortTables(schema: ChoirySchemaIR): Array<[string, TableIR]> {
  return [...schema.tables.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function plansByTable(plans: QueryPlan[]): Map<string, QueryPlan[]> {
  const map = new Map<string, QueryPlan[]>();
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

function writeTypesFile(project: Project, schema: ChoirySchemaIR, outputRoot: string): void {
  const filePath = path.join(outputRoot, "types.ts");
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
    const ifaceName = rowTypeName(table);
    const props = table.columns
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ name: c.name, type: columnTsType(c) }));

    sf.addInterface({
      isExported: true,
      name: ifaceName,
      properties: props,
    });
  }

  // DB interface for Kysely
  sf.addInterface({
    isExported: true,
    name: "DB",
    properties: stableSortTables(schema).map(([tableKey, table]) => ({
      name: JSON.stringify(kyselyTableKey(tableKey, table)),
      type: rowTypeName(table),
    })),
  });

  sf.formatText({ indentSize: 2 });
}

function jsdocForPlan(p: QueryPlan): string {
  return `${p.description}\n\n@generated`; // stable minimal JSDoc
}

function writeQueriesForTable(
  project: Project,
  schema: ChoirySchemaIR,
  tableKey: string,
  table: TableIR,
  plans: QueryPlan[],
  outputRoot: string
): { importKey: string; moduleRelPath: string } {
  const fileBase = table.name.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
  const rel = path.posix.join("queries", `${fileBase}.ts`);
  const abs = path.join(outputRoot, rel);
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
      const current = rowTypeName(table);
      const related = plans
        .filter((p) => p.kind === "FIND_WITH_RELATION")
        .map((p) => {
          const childTableKey = p.meta?.childTable as string | undefined;
          if (!childTableKey) return undefined;
          const child = schema.tables.get(childTableKey);
          return child ? rowTypeName(child) : undefined;
        })
        .filter((x): x is string => Boolean(x));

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

  const tableNameLiteral = JSON.stringify(kyselyTableKey(tableKey, table));

  const row = rowTypeName(table);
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

    const statements: string[] = [];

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
          statements.push(
            `if (params?.where?.${c.name} !== undefined) q = q.where(${JSON.stringify(c.name)}, "=", params.where.${c.name});`
          );
        }
        statements.push("const row = await q.executeTakeFirst();");
        statements.push("return Number(row?.count ?? 0);");
        break;
      }
      case "FIND_MANY": {
        statements.push(`let q = db.selectFrom(${tableNameLiteral}).selectAll();`);
        for (const c of scalarCols) {
          statements.push(
            `if (params?.where?.${c.name} !== undefined) q = q.where(${JSON.stringify(c.name)}, "=", params.where.${c.name});`
          );
        }
        statements.push(`if (params?.limit !== undefined) q = q.limit(params.limit);`);
        statements.push(`if (params?.offset !== undefined) q = q.offset(params.offset);`);
        statements.push("return await q.execute();");
        break;
      }
      case "LIST_RECENT": {
        const createdCol = table.columns.find((c) => c.semantic === "created_at")?.name ?? "created_at";
        statements.push(`const limit = params?.limit ?? 25;`);
        statements.push(
          `return await db.selectFrom(${tableNameLiteral}).selectAll().orderBy(${JSON.stringify(createdCol)}, "desc").limit(limit).execute();`
        );
        break;
      }
      case "COUNT_BY_STATUS": {
        const statusCol = p.meta?.statusColumn ?? table.columns.find((c) => c.semantic === "status")?.name;
        if (!statusCol) {
          statements.push("return []; // no status column detected");
          break;
        }
        statements.push(
          `const rows = await db.selectFrom(${tableNameLiteral}).select([${JSON.stringify(statusCol)}, (eb) => eb.fn.countAll().as("count")]).groupBy(${JSON.stringify(statusCol)}).execute();`
        );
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
        statements.push(
          `const bucketExpr = sql<string>\`date_trunc(\${sql.lit(bucket)}, \${sql.ref(${JSON.stringify(
            timeCol
          )})})\`.as("bucket");`
        );
        statements.push(
          `const rows = await db
  .selectFrom(${tableNameLiteral})
  .select([
    bucketExpr,
    sql<number>\`sum(\${sql.ref(${JSON.stringify(amountCol)})})\`.as("sum"),
  ])
  .groupBy("bucket")
  .orderBy("bucket", "asc")
  .execute();`
        );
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
          ? JSON.stringify(kyselyTableKey(childTableKey, childTable))
          : JSON.stringify(childTableKey);

        statements.push(
          `const parent = await db.selectFrom(${tableNameLiteral}).selectAll().where(${JSON.stringify(parentPk)}, "=", params.${parentPk}).executeTakeFirst();`
        );
        statements.push("if (!parent) return null;");
        statements.push(
          `const related = await db.selectFrom(${childTableNameLiteral}).selectAll().where(${JSON.stringify(childFk)}, "=", params.${parentPk}).execute();`
        );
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

function writeQueriesIndex(project: Project, schema: ChoirySchemaIR, plans: QueryPlan[], outputRoot: string): void {
  const abs = path.join(outputRoot, "queries", "index.ts");
  const sf = project.createSourceFile(abs, "", { overwrite: true });
  sf.insertText(0, bannerComment() + "\n\n");

  const byTable = plansByTable(plans);

  const imports: Array<{ ns: string; spec: string }> = [];
  for (const [tableKey, table] of stableSortTables(schema)) {
    const plansForTable = byTable.get(tableKey) ?? [];
    if (plansForTable.length === 0) continue;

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

function writeRootIndex(project: Project, outputRoot: string): void {
  const abs = path.join(outputRoot, "index.ts");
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

export function generateOutputFiles(schema: ChoirySchemaIR, plans: QueryPlan[]): GenerateFilesResult {
  const project = new Project({
    useInMemoryFileSystem: true,
    manipulationSettings: {
      quoteKind: QuoteKind.Double,
    },
    compilerOptions: {
      target: ScriptTarget.ES2022,
    },
  });

  const outputRoot = "/out";

  writeTypesFile(project, schema, outputRoot);

  const byTable = plansByTable(plans);

  for (const [tableKey, table] of stableSortTables(schema)) {
    const plansForTable = byTable.get(tableKey) ?? [];
    if (plansForTable.length === 0) continue;
    writeQueriesForTable(project, schema, tableKey, table, plansForTable, outputRoot);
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
    banner: GENERATED_BANNER,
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
