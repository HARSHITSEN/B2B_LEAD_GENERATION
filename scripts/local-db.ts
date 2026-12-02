// Starts a local PostgreSQL server for development without installing Postgres or Docker.
// Uses the `embedded-postgres` package (real PostgreSQL binaries). Data lives in ./.local-db.
//   npm run db:local     (leave it running in its own terminal)
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const dataDir = path.resolve(".local-db");
const port = Number(process.env.LOCAL_DB_PORT ?? 54329);

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "trivora",
    password: "trivora_local_dev",
    port,
    persistent: true,
    onLog: (m) => { if (process.env.LOCAL_DB_VERBOSE || /error|fatal/i.test(String(m))) console.log(String(m).trim()); },
    onError: (e) => console.error(String(e)),
  });
  const fresh = !existsSync(path.join(dataDir, "PG_VERSION"));
  if (fresh) await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase("trivora");
  } catch (e) {
    if (!/already exists/i.test(String(e))) throw e;
  }
  console.log(`Local PostgreSQL running on port ${port}`);
  console.log(`DATABASE_URL="postgresql://trivora:trivora_local_dev@localhost:${port}/trivora"`);
  const stop = async () => {
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
