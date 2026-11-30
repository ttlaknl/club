import { AsyncLocalStorage } from 'node:async_hooks';
import mysql, { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

export const MYSQL_CONFIG = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || 'ClubHarmony2026!',
  database: process.env.MYSQL_DATABASE || 'club_harmony',
};

interface TxStore {
  conn: PoolConnection;
  depth: number;
}

const txStorage = new AsyncLocalStorage<TxStore>();

let poolInstance: Pool | null = null;

export function getPool(): Pool {
  if (!poolInstance) {
    poolInstance = mysql.createPool({
      host: MYSQL_CONFIG.host,
      port: MYSQL_CONFIG.port,
      user: MYSQL_CONFIG.user,
      password: MYSQL_CONFIG.password,
      database: MYSQL_CONFIG.database,
      waitForConnections: true,
      connectionLimit: 15,
      queueLimit: 0,
      charset: 'utf8mb4',
      timezone: '+08:00',
      dateStrings: true,
      decimalNumbers: true,
      multipleStatements: true,
    });
  }
  return poolInstance;
}

function normalizeParams(params: any[]): any[] {
  return params.map((p) => (p === undefined ? null : p));
}

function getExecutor(): Pool | PoolConnection {
  return txStorage.getStore()?.conn ?? getPool();
}

export const db = {
  async get<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    const [rows] = await getExecutor().query<RowDataPacket[]>(sql, normalizeParams(params));
    return (rows[0] as T | undefined) ?? undefined;
  },

  async all<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const [rows] = await getExecutor().query<RowDataPacket[]>(sql, normalizeParams(params));
    return rows as T[];
  },

  async run(sql: string, params: any[] = []): Promise<{ lastInsertRowid: number; changes: number }> {
    const [result] = await getExecutor().query<ResultSetHeader>(sql, normalizeParams(params));
    return {
      lastInsertRowid: Number(result.insertId || 0),
      changes: Number(result.affectedRows || 0),
    };
  },

  async exec(sql: string): Promise<void> {
    await getExecutor().query(sql);
  },
};

/**
 * 若目标数据库不存在则自动创建（带连接重试，兼容容器冷启动）
 */
export async function ensureDatabaseExists(maxRetries = 20, retryDelayMs = 2000): Promise<void> {
  const dbName = MYSQL_CONFIG.database.replace(/`/g, '');
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      try {
        // 优先直接连接目标数据库（兼容宝塔面板仅授权单库权限的普通 MySQL 账号）
        await getPool().query('SELECT 1');
        return;
      } catch (poolErr: any) {
        if (poolErr?.code !== 'ER_BAD_DB_ERROR') {
          throw poolErr;
        }
      }

      const conn = await mysql.createConnection({
        host: MYSQL_CONFIG.host,
        port: MYSQL_CONFIG.port,
        user: MYSQL_CONFIG.user,
        password: MYSQL_CONFIG.password,
        charset: 'utf8mb4',
        timezone: '+08:00',
      });
      try {
        await conn.query(
          `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
        );
        await conn.query("SET time_zone = '+08:00';");
      } finally {
        await conn.end();
      }
      // 初始化连接池并校验连通性
      await getPool().query('SELECT 1');
      return;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        console.log(
          `⏳ 等待 MySQL 服务就绪 (${attempt}/${maxRetries}) -> ${MYSQL_CONFIG.host}:${MYSQL_CONFIG.port}...`
        );
        await new Promise((r) => setTimeout(r, retryDelayMs));
      }
    }
  }
  throw lastError;
}

/**
 * 可重入原子事务执行器（基于 AsyncLocalStorage，嵌套调用自动使用 SAVEPOINT），遇到任何异常自动回滚
 */
export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  const existing = txStorage.getStore();
  if (!existing) {
    const conn = await getPool().getConnection();
    await conn.beginTransaction();
    try {
      const result = await txStorage.run({ conn, depth: 1 }, fn);
      await conn.commit();
      return result;
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      conn.release();
    }
  }

  const savepoint = `sp_${existing.depth}`;
  await existing.conn.query(`SAVEPOINT ${savepoint}`);
  try {
    const result = await txStorage.run({ conn: existing.conn, depth: existing.depth + 1 }, fn);
    await existing.conn.query(`RELEASE SAVEPOINT ${savepoint}`);
    return result;
  } catch (err) {
    try {
      await existing.conn.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await existing.conn.query(`RELEASE SAVEPOINT ${savepoint}`);
    } catch {
      // ignore savepoint rollback error
    }
    throw err;
  }
}

export function isInTransaction(): boolean {
  return Boolean(txStorage.getStore());
}

export function getDbPath(): string {
  return `mysql://${MYSQL_CONFIG.user}@${MYSQL_CONFIG.host}:${MYSQL_CONFIG.port}/${MYSQL_CONFIG.database}`;
}

export async function closeDatabase(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
