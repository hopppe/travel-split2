import { Pool, type PoolClient, neon } from '@neondatabase/serverless';

function url() {
  const u = process.env.DATABASE_URL;
  if (!u) throw new Error('DATABASE_URL is not set');
  return u;
}

/** One-shot queries over HTTP (fast, no connection). */
export const sql = (strings: TemplateStringsArray, ...values: unknown[]) => neon(url())(strings, ...values) as Promise<any[]>;

/** Interactive transaction over a WebSocket connection (needed for SELECT ... FOR UPDATE). */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: url() });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}
