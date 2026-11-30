import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const DEFAULT_JWT_SECRET = 'ClubHarmony_JWT_MasterKey_2026';
const DEFAULT_DYN_SECRET = 'ClubHarmony_DynQR_2026';
const JWT_SECRET = process.env.JWT_SECRET || DEFAULT_JWT_SECRET;
const DYNAMIC_CODE_SECRET = process.env.DYNAMIC_CODE_SECRET || DEFAULT_DYN_SECRET;

export function warnIfUsingDefaultSecrets(): void {
  if (process.env.NODE_ENV !== 'production') return;
  const warnings: string[] = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_JWT_SECRET) {
    warnings.push('JWT_SECRET');
  }
  if (!process.env.DYNAMIC_CODE_SECRET || process.env.DYNAMIC_CODE_SECRET === DEFAULT_DYN_SECRET) {
    warnings.push('DYNAMIC_CODE_SECRET');
  }
  if (
    !process.env.PHONE_OBFUSCATION_SECRET ||
    process.env.PHONE_OBFUSCATION_SECRET === 'ClubHarmony_AntiPoaching_Secret_2026_#9988'
  ) {
    warnings.push('PHONE_OBFUSCATION_SECRET');
  }
  if (warnings.length > 0) {
    console.warn(`⚠️ [安全提醒] 生产环境检测到默认密钥兜底值: ${warnings.join(', ')}，请在环境变量中配置强随机密钥！`);
  }
}

export function hashStaffPassword(rawPwd: string): string {
  const clean = String(rawPwd || '').trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(clean, salt, 10000, 32, 'sha256').toString('hex');
  return `pbkdf2$${salt}$${derived}`;
}

export function verifyStaffPassword(rawPwd: string, storedHash: string): { valid: boolean; needsRehash: boolean } {
  const clean = String(rawPwd || '');
  if (!storedHash) return { valid: false, needsRehash: false };
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, hex] = parts;
    const derived = crypto.pbkdf2Sync(clean, salt, 10000, 32, 'sha256').toString('hex');
    const valid =
      derived.length === hex.length &&
      crypto.timingSafeEqual(Buffer.from(derived, 'hex'), Buffer.from(hex, 'hex'));
    return { valid, needsRehash: false };
  }
  const legacy = crypto.createHash('sha256').update(`STAFF_SALT:${clean}`).digest('hex');
  const valid =
    legacy.length === storedHash.length &&
    crypto.timingSafeEqual(Buffer.from(legacy, 'hex'), Buffer.from(storedHash, 'hex'));
  return { valid, needsRehash: valid };
}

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

export function signWxBindToken(wxOpenId: string, wxUnionId?: string | null): string {
  return jwt.sign(
    { purpose: 'WX_BIND', wxOpenId, wxUnionId: wxUnionId || null },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
}

export function verifyWxBindToken(token: string): { wxOpenId: string; wxUnionId: string | null } {
  const decoded = jwt.verify(token, JWT_SECRET) as any;
  if (!decoded || decoded.purpose !== 'WX_BIND' || !decoded.wxOpenId) {
    throw new Error('微信绑定凭证无效或已过期，请重新触发微信授权');
  }
  return {
    wxOpenId: String(decoded.wxOpenId),
    wxUnionId: decoded.wxUnionId ? String(decoded.wxUnionId) : null,
  };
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
