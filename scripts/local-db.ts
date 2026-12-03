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
    // Always UTF-8: on Windows initdb otherwise inherits WIN1252, which cannot store ₹, →, or Indic scripts.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (m) => { if (process.env.LOCAL_DB_VERBOSE || /error|fatal/i.test(String(m))) console.log(String(m).trim()); },
    onError: (e) => console.error(String(e)),
  });
  const fresh = !existsSync(path.join(dataDir, "PG_VERSION"));
  if (fresh) await pg.initialise();
  await pg.start();
  const admin = pg.getPgClient("postgres", "localhost");
  await admin.connect();
  try {
    const existing = await admin.query<{ enc: string }>("SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = 'trivora'");
    if (!existing.rowCount) {
      await admin.query("CREATE DATABASE trivora ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0");
      console.log("Created database 'trivora' (UTF8). Run `npm run db:deploy && npm run db:seed`.");
    } else if (existing.rows[0].enc !== "UTF8") {
      console.warn(
        `WARNING: database 'trivora' uses ${existing.rows[0].enc} encoding and cannot store non-Latin text.
` +
          "Recreate it: stop this script, delete the .local-db folder, start again, then run `npm run db:deploy && npm run db:seed`.",
      );
    }
  } finally {
    await admin.end();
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
