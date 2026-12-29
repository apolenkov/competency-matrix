import { defineConfig } from "prisma/config";

// Only commands that open the database use the address; the schema commands need any value here.
const url = process.env.DATABASE_URL ?? "postgresql://localhost:5432/unused";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url },
});
