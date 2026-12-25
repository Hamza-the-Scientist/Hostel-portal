import { AppDataSource } from '../config/database';

export function isDemoResetEnabled(): boolean {
  const raw = process.env.ALLOW_DEMO_RESET;
  if (raw !== undefined) {
    return raw.trim().toLowerCase() === 'true';
  }
  return process.env.NODE_ENV !== 'production';
}

/**
 * Acquires the MySQL session-level advisory lock 'allocation_ops' on a dedicated
 * QueryRunner connection, runs fn(), and always releases the lock + connection.
 * Throws 409 if another allocation operation is currently holding the lock.
 */
export async function withAllocationLock<T>(fn: () => Promise<T>): Promise<T> {
  const qr = AppDataSource.createQueryRunner();
  await qr.connect();
  try {
    const rows: Array<{ acquired: number | string | null }> = await qr.query(
      "SELECT GET_LOCK('allocation_ops', 0) AS acquired"
    );
    const acquired = Number(rows?.[0]?.acquired ?? 0);
    if (acquired !== 1) {
      throw { status: 409, message: 'Another allocation operation is running' };
    }
    return await fn();
  } finally {
    await qr.query("SELECT RELEASE_LOCK('allocation_ops')").catch(() => {});
    await qr.release();
  }
}
