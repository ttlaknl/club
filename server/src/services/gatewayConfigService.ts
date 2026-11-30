import crypto from 'node:crypto';
import { db } from '../db/database';

export type GatewayKey =
  | 'WECHAT_PAY'
  | 'ALIPAY'
  | 'SMS_GATEWAY'
  | 'WECHAT_MP'
  | 'WECHAT_MINIAPP'
  | 'AUTH_LOGIN_POLICY';

const CONFIG_MASTER_KEY = crypto
  .createHash('sha256')
  .update(process.env.CONFIG_SECRET || process.env.JWT_SECRET || 'ClubHarmony_JWT_MasterKey_2026')
  .digest();

const SECRET_FIELDS: Record<GatewayKey, string[]> = {
  WECHAT_PAY: ['apiV3Key', 'privateKeyPem'],
  ALIPAY: ['appPrivateKey', 'alipayPublicKey'],
  SMS_GATEWAY: ['accessKeySecret'],
  WECHAT_MP: ['appSecret'],
  WECHAT_MINIAPP: ['appSecret'],
  AUTH_LOGIN_POLICY: [],
};

const DEFAULT_CONFIGS: Record<GatewayKey, { isEnabled: boolean; mode: string; config: Record<string, any> }> = {
  WECHAT_PAY: {
    isEnabled: false,
    mode: 'SIMULATED',
    config: {
      appId: '',
      mchId: '',
      certSerialNo: '',
      apiV3Key: '',
      privateKeyPem: '',
      notifyUrl: '',
      staticQrUrl: '',
    },
  },
  ALIPAY: {
    isEnabled: false,
    mode: 'SIMULATED',
    config: {
      appId: '',
      pid: '',
      signType: 'RSA2',
      gatewayUrl: 'https://openapi.alipay.com/gateway.do',
      appPrivateKey: '',
      alipayPublicKey: '',
      notifyUrl: '',
      staticQrUrl: '',
    },
  },
  SMS_GATEWAY: {
    isEnabled: false,
    mode: 'SIMULATED',
    config: {
      provider: 'SIMULATED', // SIMULATED / ALIYUN / TENCENT
      accessKeyId: '',
      accessKeySecret: '',
      sdkAppId: '',
      signName: '',
      region: 'cn-hangzhou',
      templates: {
        SMS_BOOKING_CONFIRMED: '',
        SMS_BOOKING_CANCELLED: '',
        SMS_WAITLIST_AVAILABLE: '',
        SMS_RECHARGE_SUCCESS: '',
        SMS_ORDER_PAID: '',
        SMS_ASSET_RECEIVED: '',
        SMS_VERIFY_CODE: '',
      },
    },
  },
  WECHAT_MP: {
    isEnabled: true,
    mode: 'SIMULATED',
    config: {
      appId: '',
      appSecret: '',
      oauthScope: 'snsapi_base',
      autoLoginEnabled: true,
    },
  },
  WECHAT_MINIAPP: {
    isEnabled: true,
    mode: 'SIMULATED',
    config: {
      appId: '',
      appSecret: '',
      phoneQuickLoginEnabled: true,
      autoRegisterEnabled: true,
      defaultLevel: 'GOLD',
      envVersion: 'release',
    },
  },
  AUTH_LOGIN_POLICY: {
    isEnabled: true,
    mode: 'PRODUCTION',
    config: {
      passwordLoginEnabled: true,
      smsQuickLoginEnabled: true,
      wechatMpAutoLoginEnabled: true,
      miniappQuickLoginEnabled: true,
      smsCodeTtlMinutes: 5,
      maxLoginFailCount: 5,
    },
  },
};

function encryptSecret(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', CONFIG_MASTER_KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `ENCv1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecret(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith('ENCv1:')) return stored;
  const parts = stored.split(':');
  if (parts.length !== 4) return '';
  const [, ivHex, tagHex, encHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', CONFIG_MASTER_KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
}

function maskSecretValue(plain: string): string {
  if (!plain) return '';
  if (plain.length <= 8) return '********';
  return `${plain.slice(0, 4)}****${plain.slice(-4)}`;
}

function isMaskedPlaceholder(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  return val.includes('****') && val.length >= 8;
}

function getMissingFields(key: GatewayKey, mode: string, cfg: Record<string, any>): string[] {
  if (mode === 'SIMULATED') return [];
  const missing: string[] = [];
  if (key === 'WECHAT_PAY') {
    if (!cfg.appId) missing.push('AppID');
    if (!cfg.mchId) missing.push('商户号 MchID');
    if (!cfg.certSerialNo) missing.push('证书序列号');
    if (!cfg.apiV3Key) missing.push('APIv3 密钥');
    if (!cfg.privateKeyPem) missing.push('商户私钥 PEM');
    if (!cfg.notifyUrl) missing.push('异步回调 NotifyURL');
  } else if (key === 'ALIPAY') {
    if (!cfg.appId) missing.push('应用 AppID');
    if (!cfg.appPrivateKey) missing.push('应用私钥 RSA2');
    if (!cfg.alipayPublicKey) missing.push('支付宝公钥');
    if (!cfg.notifyUrl) missing.push('异步回调 NotifyURL');
  } else if (key === 'SMS_GATEWAY') {
    if (!cfg.accessKeyId) missing.push('AccessKey ID / SecretId');
    if (!cfg.accessKeySecret) missing.push('AccessKey Secret');
    if (!cfg.signName) missing.push('已备案短信签名');
    if (cfg.provider === 'TENCENT' && !cfg.sdkAppId) missing.push('腾讯云 SdkAppId');
  } else if (key === 'WECHAT_MP') {
    if (!cfg.appId) missing.push('公众号 AppID');
    if (!cfg.appSecret) missing.push('公众号 AppSecret');
  } else if (key === 'WECHAT_MINIAPP') {
    if (!cfg.appId) missing.push('小程序 AppID');
    if (!cfg.appSecret) missing.push('小程序 AppSecret');
  }
  return missing;
}

export async function getGatewayRuntimeConfig(key: GatewayKey): Promise<{
  gatewayKey: GatewayKey;
  isEnabled: boolean;
  mode: string;
  config: Record<string, any>;
  updatedAt: string | null;
  updatedBy: string;
}> {
  const def = DEFAULT_CONFIGS[key];
  const row = await db.get<any>('SELECT * FROM gateway_configs WHERE gateway_key = ?', [key]);
  if (!row) {
    return {
      gatewayKey: key,
      isEnabled: def.isEnabled,
      mode: def.mode,
      config: structuredClone(def.config),
      updatedAt: null,
      updatedBy: 'SYSTEM',
    };
  }

  let parsed: Record<string, any> = {};
  try {
    parsed = JSON.parse(row.config_json || '{}');
  } catch {
    parsed = {};
  }

  const merged: Record<string, any> = {
    ...structuredClone(def.config),
    ...parsed,
  };
  if (key === 'SMS_GATEWAY') {
    merged.templates = { ...def.config.templates, ...(parsed.templates || {}) };
  }

  for (const field of SECRET_FIELDS[key]) {
    if (typeof merged[field] === 'string' && merged[field]) {
      merged[field] = decryptSecret(merged[field]);
    }
  }

  return {
    gatewayKey: key,
    isEnabled: row.is_enabled === 1,
    mode: row.mode || def.mode,
    config: merged,
    updatedAt: row.updated_at || null,
    updatedBy: row.updated_by || 'SYSTEM',
  };
}

export async function getAllGatewayConfigsForAdmin() {
  const keys: GatewayKey[] = [
    'WECHAT_PAY',
    'ALIPAY',
    'SMS_GATEWAY',
    'WECHAT_MP',
    'WECHAT_MINIAPP',
    'AUTH_LOGIN_POLICY',
  ];
  const result: Record<string, any> = {};

  for (const key of keys) {
    const rt = await getGatewayRuntimeConfig(key);
    const maskedCfg = { ...rt.config };
    const secretConfigured: Record<string, boolean> = {};
    for (const field of SECRET_FIELDS[key]) {
      const raw = String(rt.config[field] || '');
      secretConfigured[field] = raw.length > 0;
      maskedCfg[field] = maskSecretValue(raw);
    }

    const effectiveMode = key === 'SMS_GATEWAY' ? (rt.config.provider || rt.mode) : rt.mode;
    const missingFields = getMissingFields(key, effectiveMode, rt.config);

    result[key] = {
      gatewayKey: key,
      isEnabled: rt.isEnabled,
      mode: rt.mode,
      config: maskedCfg,
      secretConfigured,
      missingFields,
      ready: rt.isEnabled && effectiveMode !== 'SIMULATED' && missingFields.length === 0,
      updatedAt: rt.updatedAt,
      updatedBy: rt.updatedBy,
    };
  }

  return result;
}

export async function saveGatewayConfig(
  key: GatewayKey,
  payload: {
    isEnabled?: boolean;
    mode?: string;
    config?: Record<string, any>;
    clearSecrets?: string[];
  },
  operatorName: string,
  operatorRole: string
) {
  if (!DEFAULT_CONFIGS[key]) {
    throw new Error('不支持的网关配置类型');
  }

  const existing = await getGatewayRuntimeConfig(key);
  const nextIsEnabled = payload.isEnabled !== undefined ? Boolean(payload.isEnabled) : existing.isEnabled;
  const incomingCfg = payload.config || {};
  const mergedPlain: Record<string, any> = {
    ...existing.config,
    ...incomingCfg,
  };

  if (key === 'SMS_GATEWAY') {
    mergedPlain.templates = {
      ...existing.config.templates,
      ...(incomingCfg.templates || {}),
    };
    const nextProvider = String(mergedPlain.provider || 'SIMULATED').toUpperCase();
    if (!['SIMULATED', 'ALIYUN', 'TENCENT'].includes(nextProvider)) {
      throw new Error('短信服务商仅支持 SIMULATED / ALIYUN / TENCENT');
    }
    mergedPlain.provider = nextProvider;
  }

  const nextMode =
    key === 'SMS_GATEWAY'
      ? mergedPlain.provider
      : key === 'AUTH_LOGIN_POLICY'
      ? 'PRODUCTION'
      : String(payload.mode || existing.mode || 'SIMULATED').toUpperCase();

  if (key === 'WECHAT_MP') {
    if (!['SIMULATED', 'LIVE', 'PRODUCTION'].includes(nextMode)) {
      throw new Error('公众号授权模式仅支持 SIMULATED / LIVE / PRODUCTION');
    }
    const nextScope = String(mergedPlain.oauthScope || 'snsapi_base');
    if (!['snsapi_base', 'snsapi_userinfo'].includes(nextScope)) {
      throw new Error('公众号授权 Scope 仅支持 snsapi_base / snsapi_userinfo');
    }
    mergedPlain.oauthScope = nextScope;
    mergedPlain.autoLoginEnabled = mergedPlain.autoLoginEnabled !== false;
  } else if (key === 'WECHAT_MINIAPP') {
    if (!['SIMULATED', 'LIVE', 'PRODUCTION'].includes(nextMode)) {
      throw new Error('微信小程序模式仅支持 SIMULATED / LIVE / PRODUCTION');
    }
    mergedPlain.phoneQuickLoginEnabled = mergedPlain.phoneQuickLoginEnabled !== false;
    mergedPlain.autoRegisterEnabled = mergedPlain.autoRegisterEnabled !== false;
    mergedPlain.defaultLevel = ['GOLD', 'BLACK'].includes(String(mergedPlain.defaultLevel || 'GOLD'))
      ? String(mergedPlain.defaultLevel)
      : 'GOLD';
    mergedPlain.envVersion = ['release', 'trial', 'develop'].includes(String(mergedPlain.envVersion || 'release'))
      ? String(mergedPlain.envVersion)
      : 'release';
  } else if (key === 'AUTH_LOGIN_POLICY') {
    mergedPlain.passwordLoginEnabled = mergedPlain.passwordLoginEnabled !== false;
    mergedPlain.smsQuickLoginEnabled = mergedPlain.smsQuickLoginEnabled !== false;
    mergedPlain.wechatMpAutoLoginEnabled = mergedPlain.wechatMpAutoLoginEnabled !== false;
    mergedPlain.miniappQuickLoginEnabled = mergedPlain.miniappQuickLoginEnabled !== false;
    mergedPlain.smsCodeTtlMinutes = Math.max(1, Math.min(30, Number(mergedPlain.smsCodeTtlMinutes || 5)));
    mergedPlain.maxLoginFailCount = Math.max(3, Math.min(10, Number(mergedPlain.maxLoginFailCount || 5)));
  } else if (key !== 'SMS_GATEWAY' && !['SIMULATED', 'SANDBOX', 'PRODUCTION'].includes(nextMode)) {
    throw new Error('支付通道模式仅支持 SIMULATED / SANDBOX / PRODUCTION');
  }

  // 密钥字段：若前端传回脱敏占位符或未改，保留原密钥；若传 clearSecrets 则清空
  const clearSet = new Set(payload.clearSecrets || []);
  for (const field of SECRET_FIELDS[key]) {
    if (clearSet.has(field)) {
      mergedPlain[field] = '';
    } else if (field in incomingCfg) {
      const val = String(incomingCfg[field] || '').trim();
      if (!val || isMaskedPlaceholder(val)) {
        mergedPlain[field] = val === '' && clearSet.has(field) ? '' : existing.config[field] || '';
      } else {
        mergedPlain[field] = val;
      }
    }
  }

  if (nextIsEnabled && nextMode !== 'SIMULATED' && key !== 'AUTH_LOGIN_POLICY') {
    const missing = getMissingFields(key, nextMode, mergedPlain);
    if (missing.length > 0) {
      throw new Error(`启用 ${nextMode} 模式前请补全必填参数：${missing.join('、')}`);
    }
  }

  // 加密存储敏感字段
  const toStore = { ...mergedPlain };
  for (const field of SECRET_FIELDS[key]) {
    toStore[field] = mergedPlain[field] ? encryptSecret(String(mergedPlain[field])) : '';
  }

  await db.run(
    `INSERT INTO gateway_configs (gateway_key, is_enabled, mode, config_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, NOW())
     AS new_row
     ON DUPLICATE KEY UPDATE
       is_enabled = new_row.is_enabled,
       mode = new_row.mode,
       config_json = new_row.config_json,
       updated_by = new_row.updated_by,
       updated_at = NOW()`,
    [key, nextIsEnabled ? 1 : 0, nextMode, JSON.stringify(toStore), operatorName]
  );

  await db.run(
    `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, reason)
     VALUES (?, ?, 'UPDATE_GATEWAY_CONFIG', ?)`,
    [
      operatorName,
      operatorRole,
      `更新网关配置 ${key}（启用=${nextIsEnabled ? '是' : '否'}，模式=${nextMode}）`,
    ]
  );

  const all = await getAllGatewayConfigsForAdmin();
  return all[key];
}

export async function validateGatewayConfig(key: GatewayKey) {
  const rt = await getGatewayRuntimeConfig(key);
  const effectiveMode = key === 'SMS_GATEWAY' ? rt.config.provider : rt.mode;
  const missingFields = getMissingFields(key, effectiveMode, rt.config);

  const checks: { item: string; passed: boolean; detail: string }[] = [];

  if (key === 'AUTH_LOGIN_POLICY') {
    const anyWay =
      rt.config.passwordLoginEnabled !== false ||
      rt.config.smsQuickLoginEnabled !== false ||
      rt.config.wechatMpAutoLoginEnabled !== false ||
      rt.config.miniappQuickLoginEnabled !== false;
    checks.push(
      {
        item: '至少保留一种登录方式',
        passed: anyWay,
        detail: anyWay ? '登录通道策略有效' : '至少需开启一种会员登录方式',
      },
      {
        item: '验证码有效期与防爆破阈值',
        passed: rt.config.smsCodeTtlMinutes >= 1 && rt.config.maxLoginFailCount >= 3,
        detail: `短信有效期 ${rt.config.smsCodeTtlMinutes} 分钟，连续输错 ${rt.config.maxLoginFailCount} 次锁定`,
      }
    );
    return { gatewayKey: key, ok: checks.every((c) => c.passed), mode: effectiveMode, missingFields: [], checks };
  }

  if (effectiveMode === 'SIMULATED') {
    checks.push({
      item: '当前运行模式',
      passed: true,
      detail: '当前为本地模拟/记账模式，未接入外部商户实盘链路',
    });
    return { gatewayKey: key, ok: true, mode: effectiveMode, missingFields: [], checks };
  }

  checks.push({
    item: '必填凭证完整性',
    passed: missingFields.length === 0,
    detail: missingFields.length === 0 ? '全部核心凭证字段已填写并加密落库' : `缺失：${missingFields.join('、')}`,
  });

  if (key === 'WECHAT_PAY') {
    const apiV3Ok = String(rt.config.apiV3Key || '').length === 32;
    const pemOk = String(rt.config.privateKeyPem || '').includes('PRIVATE KEY');
    const urlOk = /^https:\/\//i.test(String(rt.config.notifyUrl || ''));
    checks.push(
      { item: 'APIv3 密钥长度校验 (32位)', passed: apiV3Ok, detail: apiV3Ok ? '格式符合 32 字符要求' : '微信 APIv3 密钥应为 32 位字符' },
      { item: '商户私钥 PEM 格式校验', passed: pemOk, detail: pemOk ? '检测到 PEM 私钥头尾标识' : '请粘贴完整 -----BEGIN PRIVATE KEY----- 内容' },
      { item: '回调地址 HTTPS 校验', passed: urlOk, detail: urlOk ? '回调地址符合 HTTPS 要求' : '生产回调地址必须以 https:// 开头' }
    );
  } else if (key === 'ALIPAY') {
    const privLen = String(rt.config.appPrivateKey || '').length >= 128;
    const pubLen = String(rt.config.alipayPublicKey || '').length >= 128;
    const urlOk = /^https?:\/\//i.test(String(rt.config.notifyUrl || ''));
    checks.push(
      { item: '应用私钥 RSA2 长度校验', passed: privLen, detail: privLen ? '私钥长度正常' : '应用私钥内容过短，请检查是否完整粘贴' },
      { item: '支付宝公钥长度校验', passed: pubLen, detail: pubLen ? '公钥长度正常' : '支付宝公钥内容过短，请勿误填应用公钥' },
      { item: '异步通知回调地址', passed: urlOk, detail: urlOk ? '回调地址格式合法' : '请填写有效的 http(s):// 回调地址' }
    );
  } else if (key === 'SMS_GATEWAY') {
    const tplValues = Object.values(rt.config.templates || {}).filter((v) => String(v).trim().length > 0);
    checks.push({
      item: '已配置短信模板编码数',
      passed: tplValues.length > 0,
      detail: tplValues.length > 0 ? `已配置 ${tplValues.length} 个业务模板 CODE` : '建议至少配置预订/验证码等云端审核通过的模板 CODE',
    });
  } else if (key === 'WECHAT_MP' || key === 'WECHAT_MINIAPP') {
    const appIdOk = /^wx[a-zA-Z0-9]{10,20}$/.test(String(rt.config.appId || '').trim());
    const secretOk = String(rt.config.appSecret || '').trim().length >= 16;
    checks.push(
      { item: 'AppID 格式校验', passed: appIdOk, detail: appIdOk ? 'AppID 格式符合微信规范' : 'AppID 通常以 wx 开头（18位字符）' },
      { item: 'AppSecret 长度校验', passed: secretOk, detail: secretOk ? 'AppSecret 长度正常' : 'AppSecret 长度过短，请核对开发者密钥' }
    );
    if (key === 'WECHAT_MP') {
      const scopeOk = ['snsapi_base', 'snsapi_userinfo'].includes(String(rt.config.oauthScope || 'snsapi_base'));
      checks.push({
        item: '网页授权 Scope 校验',
        passed: scopeOk,
        detail: scopeOk ? `授权模式：${rt.config.oauthScope || 'snsapi_base'}` : 'Scope 必须为 snsapi_base 或 snsapi_userinfo',
      });
    }
  }

  return {
    gatewayKey: key,
    ok: checks.every((c) => c.passed),
    mode: effectiveMode,
    missingFields,
    checks,
  };
}

export async function getPublicGatewayStatus() {
  const wx = await getGatewayRuntimeConfig('WECHAT_PAY');
  const ali = await getGatewayRuntimeConfig('ALIPAY');
  const sms = await getGatewayRuntimeConfig('SMS_GATEWAY');
  const wxMp = await getGatewayRuntimeConfig('WECHAT_MP');
  const miniapp = await getGatewayRuntimeConfig('WECHAT_MINIAPP');
  const policy = await getGatewayRuntimeConfig('AUTH_LOGIN_POLICY');

  const wxMissing = getMissingFields('WECHAT_PAY', wx.mode, wx.config);
  const aliMissing = getMissingFields('ALIPAY', ali.mode, ali.config);
  const smsProvider = sms.config.provider || sms.mode || 'SIMULATED';
  const smsMissing = getMissingFields('SMS_GATEWAY', smsProvider, sms.config);
  const wxMpMissing = getMissingFields('WECHAT_MP', wxMp.mode, wxMp.config);
  const miniMissing = getMissingFields('WECHAT_MINIAPP', miniapp.mode, miniapp.config);

  return {
    wechatPay: {
      enabled: wx.isEnabled,
      mode: wx.mode,
      ready: wx.isEnabled && wx.mode !== 'SIMULATED' && wxMissing.length === 0,
    },
    alipay: {
      enabled: ali.isEnabled,
      mode: ali.mode,
      ready: ali.isEnabled && ali.mode !== 'SIMULATED' && aliMissing.length === 0,
    },
    sms: {
      enabled: sms.isEnabled,
      provider: smsProvider,
      ready: sms.isEnabled && smsProvider !== 'SIMULATED' && smsMissing.length === 0,
    },
    wechatMp: {
      enabled: wxMp.isEnabled,
      mode: wxMp.mode,
      ready: wxMp.isEnabled && wxMp.mode !== 'SIMULATED' && wxMpMissing.length === 0,
      oauthScope: wxMp.config.oauthScope || 'snsapi_base',
      autoLoginEnabled:
        policy.config.wechatMpAutoLoginEnabled !== false && wxMp.config.autoLoginEnabled !== false,
    },
    wechatMiniapp: {
      enabled: miniapp.isEnabled,
      mode: miniapp.mode,
      ready: miniapp.isEnabled && miniapp.mode !== 'SIMULATED' && miniMissing.length === 0,
      phoneQuickLoginEnabled:
        policy.config.miniappQuickLoginEnabled !== false && miniapp.config.phoneQuickLoginEnabled !== false,
      autoRegisterEnabled: miniapp.config.autoRegisterEnabled !== false,
    },
    authPolicy: {
      passwordLoginEnabled: policy.config.passwordLoginEnabled !== false,
      smsQuickLoginEnabled: policy.config.smsQuickLoginEnabled !== false,
      wechatMpAutoLoginEnabled: policy.config.wechatMpAutoLoginEnabled !== false,
      miniappQuickLoginEnabled: policy.config.miniappQuickLoginEnabled !== false,
      smsCodeTtlMinutes: Number(policy.config.smsCodeTtlMinutes || 5),
      maxLoginFailCount: Number(policy.config.maxLoginFailCount || 5),
    },
  };
}
