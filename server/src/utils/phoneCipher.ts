import crypto from 'node:crypto';

/**
 * 手机号码算法级双向可逆混淆与防翘客隐私引擎
 *
 * 设计原则：
 * 1. 保留前 3 位（号段）与后 3 位（方便到店核对尾号）
 * 2. 中间 5 位采用「密钥置换乱序 + 基于密钥与前后缀派生的模10偏移网络」
 * 3. 输出依然为 11 位合法纯数字格式，前台与外聘员工全流程仅见混淆号，彻底防翘客
 * 4. 后端发送短信或超管审计时，底层瞬态还原真实号码，发完即从内存擦除
 */

const PHONE_SECRET = process.env.PHONE_OBFUSCATION_SECRET || 'ClubHarmony_AntiPoaching_Secret_2026_#9988';

// 5位固定置换表 π 与 逆置换表 π^-1
const PERM = [3, 0, 4, 1, 2];
const INV_PERM = [1, 3, 4, 0, 2]; // 满足 INV_PERM[PERM[i]] === i

/**
 * 基于密钥 + 手机号前3后3位派生出 5 个非零模10偏移量
 * 使得即使相同中间段在不同号段/尾号下的混淆映射也完全不同，无法通过对照猜解
 */
function deriveShifts(head3: string, tail3: string): number[] {
  const digest = crypto
    .createHmac('sha256', PHONE_SECRET)
    .update(`${head3}:${tail3}`)
    .digest();

  const shifts: number[] = [];
  for (let i = 0; i < 5; i++) {
    // 保证每个偏移量至少在 1..9 之间，避免出现某位偏移为0
    const s = (digest[i] % 9) + 1;
    shifts.push(s);
  }
  return shifts;
}

/**
 * 校验是否标准11位中国大陆手机号
 */
export function isValidPhone(phone: string): boolean {
  return /^1\d{10}$/.test(phone.trim());
}

/**
 * 将真实11位手机号混淆为防泄露11位数字（前3后3不变，中间5位可逆乱序+偏移）
 */
export function obfuscatePhone(realPhone: string): string {
  const clean = realPhone.trim();
  if (!isValidPhone(clean)) {
    throw new Error('手机号码格式不正确，需为11位数字');
  }
  const head3 = clean.slice(0, 3);
  const mid5 = clean.slice(3, 8);
  const tail3 = clean.slice(8, 11);

  const shifts = deriveShifts(head3, tail3);
  const digits = mid5.split('').map(Number);

  // 步骤1: 置换打乱顺序
  const permuted = PERM.map((srcIdx) => digits[srcIdx]);
  // 步骤2: 模10偏移
  const obfuscatedMid = permuted.map((d, idx) => (d + shifts[idx]) % 10).join('');

  return `${head3}${obfuscatedMid}${tail3}`;
}

/**
 * 将混淆后的11位手机号还原为真实11位手机号（仅限短信网关底层或超管授权审计调用）
 */
export function restorePhone(obfuscatedPhone: string): string {
  const clean = obfuscatedPhone.trim();
  if (!isValidPhone(clean)) {
    throw new Error('混淆手机号码格式异常');
  }
  const head3 = clean.slice(0, 3);
  const mid5 = clean.slice(3, 8);
  const tail3 = clean.slice(8, 11);

  const shifts = deriveShifts(head3, tail3);
  const cipherDigits = mid5.split('').map(Number);

  // 步骤1: 逆偏移
  const permuted = cipherDigits.map((c, idx) => (c - shifts[idx] + 10) % 10);
  // 步骤2: 逆置换复原原始顺序
  const originalMid = new Array<number>(5);
  for (let i = 0; i < 5; i++) {
    originalMid[PERM[i]] = permuted[i];
  }

  return `${head3}${originalMid.join('')}${tail3}`;
}

/**
 * 生成真实手机号的 HMAC-SHA256 不可逆索引哈希，用于 O(1) 登录与精准检索
 */
export function hashRealPhone(realPhone: string): string {
  const clean = realPhone.trim();
  return crypto
    .createHmac('sha256', `${PHONE_SECRET}:INDEX`)
    .update(clean)
    .digest('hex');
}

/**
 * 生成展示掩码形式（例如 138****789），可选进一步隐藏中间部分
 */
export function maskDisplayPhone(obfuscatedPhone: string): string {
  if (!obfuscatedPhone || obfuscatedPhone.length !== 11) return obfuscatedPhone;
  return `${obfuscatedPhone.slice(0, 3)}****${obfuscatedPhone.slice(8, 11)}`;
}
