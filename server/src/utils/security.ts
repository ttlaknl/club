import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'ClubHarmony_JWT_MasterKey_2026';
const DYNAMIC_CODE_SECRET = process.env.DYNAMIC_CODE_SECRET || 'ClubHarmony_DynQR_2026';

export interface AuthPayload {
  role: 'MEMBER' | 'STAFF' | 'SUPER_ADMIN';
  id: number;
  name: string;
  staffRole?: string;
  permissions?: string[];
}

/**
 * 签发登录 JWT
 */
export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): AuthPayload {
  return jwt.verify(token, JWT_SECRET) as AuthPayload;
}

/**
 * 6位数字独立支付密码加盐哈希 (PBKDF2)
 */
export function hashPayPassword(rawPwd: string, existingSalt?: string): { hash: string; salt: string } {
  if (!/^\d{6}$/.test(rawPwd)) {
    throw new Error('支付密码必须为6位纯数字');
  }
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(rawPwd, salt, 10000, 32, 'sha256').toString('hex');
  return { hash, salt };
}

export function verifyPayPassword(rawPwd: string, storedHash: string, salt: string): boolean {
  if (!/^\d{6}$/.test(rawPwd) || !storedHash || !salt) return false;
  const { hash } = hashPayPassword(rawPwd, salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(storedHash, 'hex'));
}

/**
 * 生成60秒有效期的动态会员码 Token（防截屏、一码一用）
 */
export function generateDynamicMemberCode(memberId: number): {
  token: string;
  expireAt: string;
  ttlSeconds: number;
} {
  const ttlSeconds = 60;
  const ts = Date.now();
  const nonce = crypto.randomBytes(6).toString('hex');
  const rawPayload = `MC:${memberId}:${ts}:${nonce}`;
  const sig = crypto
    .createHmac('sha256', DYNAMIC_CODE_SECRET)
    .update(rawPayload)
    .digest('hex')
    .slice(0, 16);

  const token = `${rawPayload}:${sig}`;
  const expireAt = new Date(ts + ttlSeconds * 1000).toISOString();
  return { token, expireAt, ttlSeconds };
}

/**
 * 校验动态会员码签名格式是否合法及未超时
 */
export function parseAndVerifyDynamicCode(token: string): { memberId: number; issuedAt: number } {
  const parts = token.trim().split(':');
  if (parts.length !== 5 || parts[0] !== 'MC') {
    throw new Error('无效的动态会员码');
  }
  const [, memberIdStr, tsStr, nonce, sig] = parts;
  const rawPayload = `MC:${memberIdStr}:${tsStr}:${nonce}`;
  const expectedSig = crypto
    .createHmac('sha256', DYNAMIC_CODE_SECRET)
    .update(rawPayload)
    .digest('hex')
    .slice(0, 16);

  if (sig !== expectedSig) {
    throw new Error('动态会员码签名校验失败，请刷新会员码重试');
  }
  const issuedAt = Number(tsStr);
  if (Date.now() - issuedAt > 65 * 1000) {
    throw new Error('动态会员码已过期（超过60秒），请让会员刷新后重新出示');
  }
  return { memberId: Number(memberIdStr), issuedAt };
}

/**
 * 生成规范业务单号
 */
export function generateBizNo(prefix: string): string {
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomInt(1000, 9999);
  const ms = String(now.getTime()).slice(-4);
  return `${prefix}${ymd}${ms}${rand}`;
}
