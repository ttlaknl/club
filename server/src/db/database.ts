import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(__dirname, '../../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'club_system.db');

export const db = new DatabaseSync(DB_PATH);

// 开启 WAL 与外键约束
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

let txDepth = 0;

/**
 * 可重入原子事务执行器（嵌套调用自动使用 SAVEPOINT），遇到任何异常自动回滚
 */
export function withTransaction<T>(fn: () => T): T {
  const depth = txDepth;
  const savepoint = `sp_${depth}`;
  if (depth === 0) {
    db.exec('BEGIN IMMEDIATE;');
  } else {
    db.exec(`SAVEPOINT ${savepoint};`);
  }
  txDepth += 1;
  try {
    const result = fn();
    txDepth -= 1;
    if (depth === 0) {
      db.exec('COMMIT;');
    } else {
      db.exec(`RELEASE SAVEPOINT ${savepoint};`);
    }
    return result;
  } catch (err) {
    txDepth -= 1;
    if (depth === 0) {
      db.exec('ROLLBACK;');
    } else {
      db.exec(`ROLLBACK TO SAVEPOINT ${savepoint};`);
      db.exec(`RELEASE SAVEPOINT ${savepoint};`);
    }
    throw err;
  }
}

export function isInTransaction(): boolean {
  return txDepth > 0;
}

export function getDbPath(): string {
  return DB_PATH;
}
