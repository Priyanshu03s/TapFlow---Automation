import { loadEnvConfig } from "@/lib/env";
import { createDb, applyCoreSqlConstraints } from "./index";

async function main() {
  const env = loadEnvConfig();
  // Schema migrations against Neon must use the direct (non-pooled) connection string.
  const db = await createDb(
    env.dbDriver === "neon"
      ? { driver: "neon", connectionString: env.directUrl }
      : undefined
  );
  await applyCoreSqlConstraints(db);
  console.log("TapFlow schema and constraints applied.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
