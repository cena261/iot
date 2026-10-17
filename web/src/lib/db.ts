import "server-only";
import { Pool } from "pg";

// One pool per server process, kept on globalThis so dev reloads reuse it.
const globalForDb = globalThis as typeof globalThis & { n18Pool?: Pool };

function createPool(): Pool {
  // pg treats sslmode=require as verify-full and warns; spell it out instead.
  const url = (process.env.NEON_DATABASE_URL ?? "").replace("sslmode=require", "sslmode=verify-full");
  const pool = new Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 15000 });
  // Without this listener an idle connection dropped by Neon would crash the server.
  pool.on("error", (error: Error & { code?: string }) => console.warn(`WEB_DB_RETRY|reason=${error.code ?? error.name}`));
  return pool;
}

export function db(): Pool {
  globalForDb.n18Pool ??= createPool();
  return globalForDb.n18Pool;
}
