import "dotenv/config";
import { PrismaClient } from "../../generated/prisma/client";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

// Use Prisma Client's normal SQLite connection handling.
// This avoids URI-vs-filename edge cases that can happen with sqlite adapters.
export const prisma = new PrismaClient();
