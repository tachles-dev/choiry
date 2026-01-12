import { defineConfig } from "@tachles/choiry";

export default defineConfig({
  schema: {
    source: "file",
    paths: ["./prisma/schema.prisma"],
    dialect: "auto",
  },

  watch: {
    enabled: true,
    debounceMs: 300,
  },

  output: {
    dir: "./src/choiry",
    queryFormat: "raw-sql",
    exportStyle: "barrel",
  },

  questions: {
    maxLevel: 2,
    readOnly: true,
    multiHopJoins: false,
  },

  naming: {
    tableToType: "pascal",
    columnToProperty: "camel",
    functions: "camel",
  },

  validation: {
    mode: "ir-only",
    connectionStringEnv: "DATABASE_URL",
  },

  intelligence: {
    enabled: false,
    provider: "openai",
    maxLevel: 4,
  },
});
