import crypto from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { db, withTransaction } from '../db/database';
import { hashRealPhone, isValidPhone, maskDisplayPhone, obfuscatePhone } from '../utils/phoneCipher';
import {
  generateBizNo,
  hashPayPassword,
  signAuthToken,
  signWxBindToken,
  verifyAuthToken,
  verifyPayPassword,
  verifyWxBindToken,
} from '../utils/security';
import { dispatchSmsSecurely } from '../utils/smsGateway';
import { getGatewayRuntimeConfig } from '../services/gatewayConfigService';
import { getMemberDirectReferrals } from '../services/referralService';
import {
  cancelPendingVerification,
  confirmPendingVerification,
  getMemberPendingVerifications,
  grantNewMemberCampaignReward,
  issueMemberDynamicCode,
  rechargeMember,
} from '../services/orderService';
import { transferAssetToMember } from '../services/transferService';
import {
  asyncRoute,
  requireAuth,
  requireMemberSelfOrStaff,
  requireStaffPermission,
} from '../middleware/authMiddleware';

export const memberRouter = Router();

function maskOpenId(openId?: string | null): string {
  const val = String(openId || '').trim();
  if (!val) return '';
  if (val.length <= 10) return `${val.slice(0, 3)}****`;
  return `${val.slice(0, 6)}****${val.slice(-4)}`;
}

async function resolveWechatIdentity(input: {
  code?: string;
  wxOpenId?: string;
  wxUnionId?: string;
  wxBindToken?: string;
}): Promise<{ openId: string; unionId: string | null; mode: string }> {
  const rt = await getGatewayRuntimeConfig('WECHAT_MP');
  if (!rt.isEnabled) {
    throw new Error('微信公众号绑定与自动登录通道已停用');
  }

  if (input.wxBindToken) {
    const parsed = verifyWxBindToken(String(input.wxBindToken).trim());
    return { openId: parsed.wxOpenId, unionId: parsed.wxUnionId, mode: rt.mode };
  }

  const isLive = rt.mode !== 'SIMULATED' && Boolean(rt.config.appId) && Boolean(rt.config.appSecret);
  if (isLive) {
    const code = String(input.code || '').trim();
    if (!code) {
      throw new Error('缺少微信网页授权 code，请在微信客户端内打开授权');
    }
    const url = `https://api.weixin.qq.com/sns/oauth2/access_token?appid=${encodeURIComponent(
      String(rt.config.appId)
    )}&secret=${encodeURIComponent(String(rt.config.appSecret))}&code=${encodeURIComponent(
      code
    )}&grant_type=authorization_code`;
    const resp = await fetch(url);
    const data = (await resp.json()) as any;
    if (!resp.ok || data.errcode || !data.openid) {
      throw new Error(`微信身份核验失败：${data?.errmsg || data?.errcode || '请重新发起微信授权'}`);
    }
    return {
      openId: String(data.openid),
      unionId: data.unionid ? String(data.unionid) : null,
      mode: rt.mode,
    };
  }

  // SIMULATED 模式（本地调试/非微信浏览器环境）
  const rawCode = String(input.code || '').trim();
  const rawOpenId = String(input.wxOpenId || '').trim();
  const resolved = rawOpenId || (rawCode.startsWith('SIM_WX:') ? rawCode.slice(7).trim() : rawCode);
  if (!resolved) {
    throw new Error('缺少模拟微信身份标识');
  }
  return {
    openId: resolved.slice(0, 120),
    unionId: input.wxUnionId ? String(input.wxUnionId).trim().slice(0, 120) : null,
    mode: 'SIMULATED',
  };
}

async function bindWechatIdentityToMember(memberId: number, openId: string, unionId: string | null) {
  const existing = await db.get<any>('SELECT id FROM members WHERE wx_openid = ? AND id <> ?', [openId, memberId]);
  if (existing) {
    throw new Error('该微信账号已绑定其他会籍，请先解除原绑定后再试');
  }
  await db.run(
    'UPDATE members SET wx_openid = ?, wx_unionid = COALESCE(?, wx_unionid) WHERE id = ?',
    [openId, unionId, memberId]
  );
  return db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
}

/**
 * 会员端登录（凭11位手机号或会籍编号 + 6位安全密码验证登录）
 */
memberRouter.post(
  '/login',
  asyncRoute(async (req, res) => {
    try {
      const policy = await getGatewayRuntimeConfig('AUTH_LOGIN_POLICY');
      if (policy.config.passwordLoginEnabled === false) {
        return res.status(403).json({ error: '会所后台已关闭账号密码登录，请使用微信或短信一键登录' });
      }
      const maxFail = Math.max(3, Number(policy.config.maxLoginFailCount || 5));

      const { phone, payPassword } = req.body;
      const rawAccount = String(phone || '').trim();
      const rawPwd = String(payPassword || '').trim();

      if (!rawAccount) {
        return res.status(400).json({ error: '请输入11位手机号或会籍编号' });
      }
      if (!/^\d{6}$/.test(rawPwd)) {
        return res.status(400).json({ error: '请输入6位数字安全密码' });
      }

      let member: any;
      if (isValidPhone(rawAccount)) {
        const pHash = hashRealPhone(rawAccount);
        member = await db.get('SELECT * FROM members WHERE phone_hash = ?', [pHash]);
      } else {
        member = await db.get('SELECT * FROM members WHERE member_no = ?', [rawAccount.toUpperCase()]);
      }

      if (!member) {
        return res.status(404).json({ error: '未找到该会员档案，请先注册或联系会所专属管家' });
      }
      if (member.status === 'FROZEN') {
        return res.status(403).json({ error: '该会籍当前处于冻结保护状态，请联系会所管家核验解冻' });
      }
      if (Number(member.pay_pwd_fail_count || 0) >= maxFail) {
        return res.status(403).json({
          error: `安全密码连续错误已达 ${maxFail} 次，会籍已进入安全锁定状态，请联系店长或管家核验重置`,
        });
      }

      if (!verifyPayPassword(rawPwd, member.pay_password_hash, member.pay_password_salt)) {
        const nextFails = Number(member.pay_pwd_fail_count || 0) + 1;
        await db.run('UPDATE members SET pay_pwd_fail_count = ? WHERE id = ?', [nextFails, member.id]);
        return res.status(401).json({
          error: `手机号或6位安全密码验证不正确（连续错误 ${nextFails}/${maxFail} 次将锁定）`,
        });
      }

      if (Number(member.pay_pwd_fail_count || 0) > 0) {
        await db.run('UPDATE members SET pay_pwd_fail_count = 0 WHERE id = ?', [member.id]);
      }

      const { wxBindToken, wxOpenId, wxUnionId } = req.body || {};
      if (wxBindToken || wxOpenId) {
        const identity = await resolveWechatIdentity({ wxBindToken, wxOpenId, wxUnionId });
        member = await bindWechatIdentityToMember(member.id, identity.openId, identity.unionId);
      }

      const token = signAuthToken({ role: 'MEMBER', id: member.id, name: member.name });
      return res.json({
        token,
        member: sanitizeMemberForClient(member),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 获取当前已登录会员本人的会籍档案
 */
memberRouter.get(
  '/me',
  requireAuth,
  asyncRoute(async (req, res) => {
    if (!req.authUser || req.authUser.role !== 'MEMBER') {
      return res.status(403).json({ error: '仅限会员账号访问' });
    }
    const member = await db.get('SELECT * FROM members WHERE id = ?', [req.authUser.id]);
    if (!member) {
      return res.status(404).json({ error: '会员档案不存在' });
    }
    res.json(sanitizeMemberForClient(member));
  })
);

/**
 * 发送安全验证短信（含 60 秒频率防刷限制与单次校验落库）
 */
memberRouter.post(
  '/send-sms-code',
  asyncRoute(async (req, res) => {
    try {
      const { memberId, phone, purpose } = req.body;
      const resolvedPurpose =
        purpose === 'SMS_LOGIN_CODE'
          ? 'SMS_LOGIN_CODE'
          : purpose === 'SMS_RESET_PWD'
          ? 'SMS_RESET_PWD'
          : 'SMS_VERIFY_CODE';

      if (resolvedPurpose === 'SMS_LOGIN_CODE') {
        const policy = await getGatewayRuntimeConfig('AUTH_LOGIN_POLICY');
        if (policy.config.smsQuickLoginEnabled === false) {
          return res.status(403).json({ error: '会所后台已关闭短信验证码一键登录功能' });
        }
      }

      let member: any;
      if (phone && isValidPhone(phone)) {
        member = await db.get('SELECT * FROM members WHERE phone_hash = ?', [hashRealPhone(phone)]);
      } else if (memberId) {
        const authHeader = String(req.headers.authorization || '');
        if (!authHeader.startsWith('Bearer ')) {
          return res.status(401).json({ error: '请先登录或输入11位注册手机号' });
        }
        let caller: any;
        try {
          caller = verifyAuthToken(authHeader.slice(7).trim());
        } catch {
          return res.status(401).json({ error: '登录凭证已失效，请重新登录' });
        }
        const isStaff = caller?.role === 'STAFF' || caller?.role === 'SUPER_ADMIN';
        if (!isStaff && !(caller?.role === 'MEMBER' && Number(caller.id) === Number(memberId))) {
          return res.status(403).json({ error: '无权向他人档案下发短信验证码' });
        }
        member = await db.get('SELECT * FROM members WHERE id = ?', [Number(memberId)]);
      }
      if (!member) return res.status(404).json({ error: '未找到匹配的会员档案' });
      if (resolvedPurpose === 'SMS_RESET_PWD' && member.status === 'FROZEN') {
        return res.status(403).json({ error: '该会籍当前处于冻结保护状态，请联系会所管家核验解冻' });
      }

      const targetKey = `MEMBER:${member.id}`;
      const recent = await db.get<any>(
        `SELECT id, created_at FROM sms_verify_codes
         WHERE target_key = ? AND purpose = ? AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND)
         ORDER BY id DESC LIMIT 1`,
        [targetKey, resolvedPurpose]
      );
      if (recent) {
        return res.status(429).json({ error: '短信发送过于频繁，请 60 秒后再试' });
      }

      const policy = await getGatewayRuntimeConfig('AUTH_LOGIN_POLICY');
      const ttlMinutes = Math.max(1, Number(policy.config.smsCodeTtlMinutes || 5));
      const code = String(crypto.randomInt(100000, 999999));

      await db.run(
        `UPDATE sms_verify_codes SET is_used = 1 WHERE target_key = ? AND purpose = ? AND is_used = 0`,
        [targetKey, resolvedPurpose]
      );
      await db.run(
        `INSERT INTO sms_verify_codes (target_key, phone_obfuscated, code, purpose, is_used, expire_at)
         VALUES (?, ?, ?, ?, 0, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
        [targetKey, member.phone_obfuscated, code, resolvedPurpose, ttlMinutes]
      );

      const smsRes = await dispatchSmsSecurely(member.phone_obfuscated, 'SMS_VERIFY_CODE', { code });

      res.json({
        message: '验证码已通过隐私安全网关投递至您的手机',
        ttlSeconds: ttlMinutes * 60,
        smsDispatch: smsRes,
        ...(smsRes.providerMode === 'SIMULATED' ? { simulatedCode: code } : {}),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 短信验证码一键免密登录（校验 sms_verify_codes 并在成功后单次核销）
 */
memberRouter.post(
  '/sms-login',
  asyncRoute(async (req, res) => {
    try {
      const policy = await getGatewayRuntimeConfig('AUTH_LOGIN_POLICY');
      if (policy.config.smsQuickLoginEnabled === false) {
        return res.status(403).json({ error: '会所后台已关闭短信验证码一键登录功能' });
      }

      const { phone, code, wxBindToken, wxOpenId, wxUnionId } = req.body || {};
      const cleanPhone = String(phone || '').trim();
      const cleanCode = String(code || '').trim();

      if (!isValidPhone(cleanPhone)) {
        return res.status(400).json({ error: '请输入合法的11位手机号' });
      }
      if (!/^\d{6}$/.test(cleanCode)) {
        return res.status(400).json({ error: '请输入6位短信验证码' });
      }

      let member = await db.get<any>('SELECT * FROM members WHERE phone_hash = ?', [hashRealPhone(cleanPhone)]);
      if (!member) {
        return res.status(404).json({ error: '该手机号尚未开立会籍，请联系会所管家或通过引荐链接注册' });
      }
      if (member.status === 'FROZEN') {
        return res.status(403).json({ error: '该会籍当前处于冻结保护状态，请联系会所管家核验解冻' });
      }

      const targetKey = `MEMBER:${member.id}`;
      const record = await db.get<any>(
        `SELECT * FROM sms_verify_codes
         WHERE target_key = ? AND purpose = 'SMS_LOGIN_CODE' AND is_used = 0 AND expire_at >= NOW()
         ORDER BY id DESC LIMIT 1`,
        [targetKey]
      );
      if (!record || record.code !== cleanCode) {
        return res.status(401).json({ error: '短信验证码不正确或已过期' });
      }

      const consumeRes = await db.run(
        'UPDATE sms_verify_codes SET is_used = 1 WHERE id = ? AND is_used = 0',
        [record.id]
      );
      if (consumeRes.changes !== 1) {
        return res.status(401).json({ error: '短信验证码已失效，请重新获取' });
      }

      if (wxBindToken || wxOpenId) {
        const identity = await resolveWechatIdentity({ wxBindToken, wxOpenId, wxUnionId });
        member = await bindWechatIdentityToMember(member.id, identity.openId, identity.unionId);
      }

      const token = signAuthToken({ role: 'MEMBER', id: member.id, name: member.name });
      res.json({
        token,
        member: sanitizeMemberForClient(member),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 根据引荐链接参数（会籍号如 VIP-0001 或 ID）查询引荐人信息
 */
memberRouter.get(
  '/by-invite/:code',
  asyncRoute(async (req, res) => {
    const code = String(req.params.code || '').trim();
    if (!code) return res.status(400).json({ error: '无效的引荐链接参数' });
    const ref = await db.get<any>(
      'SELECT id, member_no, name, level FROM members WHERE member_no = ? OR CAST(id AS CHAR) = ?',
      [code, code]
    );
    if (!ref) return res.status(404).json({ error: '未找到对应的引荐人信息' });
    res.json({
      id: ref.id,
      memberNo: ref.member_no,
      name: ref.name,
      level: ref.level,
    });
  })
);

/**
 * 会员自主注册开通会籍
 */
memberRouter.post(
  '/register',
  asyncRoute(async (req, res) => {
    try {
      const { name, phone, payPassword, referrerId, inviteCode } = req.body;
      const cleanName = String(name || '').trim();
      const cleanPhone = String(phone || '').trim();
      const cleanPwd = String(payPassword || '').trim();

      if (!cleanName || !isValidPhone(cleanPhone)) {
        return res.status(400).json({ error: '请填写尊姓大名与合法的11位手机号' });
      }
      if (!/^\d{6}$/.test(cleanPwd)) {
        return res.status(400).json({ error: '请设置6位纯数字安全支付密码' });
      }

      const pHash = hashRealPhone(cleanPhone);
      const exists = await db.get('SELECT id FROM members WHERE phone_hash = ?', [pHash]);
      if (exists) {
        return res.status(400).json({ error: '该手机号已开通会籍，请直接登录' });
      }

      const pwdObj = hashPayPassword(cleanPwd);
      const obfPhone = obfuscatePhone(cleanPhone);
      const last3 = cleanPhone.slice(-3);

      const newMember = await withTransaction(async () => {
        let refId: number | null = null;
        let refPath = '/';
        let ref: any = null;
        if (referrerId) {
          ref = await db.get('SELECT id, referrer_path FROM members WHERE id = ?', [Number(referrerId)]);
        } else if (inviteCode) {
          const code = String(inviteCode).trim();
          ref = await db.get(
            'SELECT id, referrer_path FROM members WHERE member_no = ? OR CAST(id AS CHAR) = ?',
            [code, code]
          );
        }
        if (ref) {
          refId = ref.id;
          refPath = `${ref.referrer_path}${ref.id}/`;
        }
        const memberNo = generateBizNo('VIP').slice(0, 12);
        const info = await db.run(
          `INSERT INTO members (member_no, name, phone_obfuscated, phone_hash, phone_last3, level, pay_password_hash, pay_password_salt, referrer_id, referrer_path)
           VALUES (?, ?, ?, ?, ?, 'GOLD', ?, ?, ?, ?)`,
          [memberNo, cleanName, obfPhone, pHash, last3, pwdObj.hash, pwdObj.salt, refId, refPath]
        );

        const newId = Number(info.lastInsertRowid);
        await grantNewMemberCampaignReward(newId, '会员自主注册入会礼');
        return db.get('SELECT * FROM members WHERE id = ?', [newId]);
      });

      let finalMember: any = newMember;
      const { wxBindToken, wxOpenId, wxUnionId } = req.body || {};
      if ((wxBindToken || wxOpenId) && finalMember?.id) {
        const identity = await resolveWechatIdentity({ wxBindToken, wxOpenId, wxUnionId });
        finalMember = await bindWechatIdentityToMember(finalMember.id, identity.openId, identity.unionId);
      }

      const token = signAuthToken({ role: 'MEMBER', id: finalMember.id, name: cleanName });
      res.json({ token, member: sanitizeMemberForClient(finalMember) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 获取会所品牌与店名配置
 */
memberRouter.get(
  '/club-settings',
  asyncRoute(async (_req, res) => {
    const row = await db.get('SELECT * FROM club_settings WHERE id = 1');
    res.json(row || {});
  })
);

/**
 * 获取当前启用中的营销活动
 */
memberRouter.get(
  '/campaigns',
  asyncRoute(async (_req, res) => {
    const rows = await db.all(
      'SELECT * FROM campaigns WHERE is_active = 1 ORDER BY threshold_amount ASC, id ASC'
    );
    res.json(rows);
  })
);

/**
 * 获取会员个人中心完整画像
 */
memberRouter.get(
  '/:id/overview',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      const custodies = await db.all<any>(
        'SELECT * FROM custody_items WHERE member_id = ? ORDER BY id DESC',
        [memberId]
      );

      const custodyLogs = await db.all<any>(
        `SELECT cl.*, ci.item_name, ci.unit
         FROM custody_logs cl
         JOIN custody_items ci ON cl.custody_id = ci.id
         WHERE cl.member_id = ? ORDER BY cl.id DESC LIMIT 30`,
        [memberId]
      );

      const cigars = await db.all<any>(
        'SELECT * FROM cigar_custodies WHERE member_id = ? ORDER BY id DESC',
        [memberId]
      );

      const cigarCareLogs = await db.all<any>(
        `SELECT cl.*, cc.cigar_name
         FROM cigar_care_logs cl
         JOIN cigar_custodies cc ON cl.cigar_custody_id = cc.id
         WHERE cl.member_id = ? ORDER BY cl.id DESC LIMIT 30`,
        [memberId]
      );

      const tastingNotes = await db.all<any>(
        'SELECT * FROM cigar_tasting_notes WHERE member_id = ? ORDER BY id DESC',
        [memberId]
      );

      const bookings = await db.all<any>(
        `SELECT b.*, v.name as venue_name
         FROM bookings b
         JOIN venues v ON b.venue_id = v.id
         WHERE b.member_id = ? ORDER BY b.booking_date DESC, b.id DESC LIMIT 20`,
        [memberId]
      );

      const purchaseHistory = await db.all<any>(
        `SELECT oi.*, o.order_no, o.created_at, o.pay_status
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         WHERE oi.member_id = ? AND o.pay_status != 'REFUNDED'
         ORDER BY oi.id DESC LIMIT 40`,
        [memberId]
      );

      const walletLogs = await db.all<any>(
        'SELECT * FROM wallet_logs WHERE member_id = ? ORDER BY id DESC LIMIT 30',
        [memberId]
      );

      const rechargeRequests = await db.all<any>(
        'SELECT * FROM recharge_requests WHERE member_id = ? ORDER BY id DESC LIMIT 20',
        [memberId]
      );

      const onlineOrdersRaw = await db.all<any>(
        'SELECT * FROM online_orders WHERE member_id = ? ORDER BY id DESC LIMIT 20',
        [memberId]
      );
      const productRows = await db.all<any>('SELECT id, name, unit FROM products');
      const prodMap = new Map(productRows.map((p: any) => [Number(p.id), p]));
      const onlineOrders = onlineOrdersRaw.map((o: any) => {
        const parsedItems = JSON.parse(o.items_json || '[]').map((i: any) => ({
          ...i,
          productName: prodMap.get(Number(i.productId))?.name || `商品#${i.productId}`,
          unit: prodMap.get(Number(i.productId))?.unit || '件',
        }));
        return { ...o, items: parsedItems };
      });

      const transfers = await db.all<any>(
        `SELECT at.*, sm.name as sender_name, rm.name as receiver_name
         FROM asset_transfers at
         JOIN members sm ON at.sender_id = sm.id
         JOIN members rm ON at.receiver_id = rm.id
         WHERE at.sender_id = ? OR at.receiver_id = ?
         ORDER BY at.id DESC LIMIT 30`,
        [memberId, memberId]
      );

      res.json({
        member: sanitizeMemberForClient(member),
        custodies,
        custodyLogs,
        cigars: cigars.map((c) => ({
          ...c,
          agedDays: Math.max(0, Math.floor((Date.now() - new Date(c.checkin_date).getTime()) / 86400000)),
        })),
        cigarCareLogs,
        tastingNotes: tastingNotes.map((t) => ({
          ...t,
          flavorTags: JSON.parse(t.flavor_tags || '[]'),
        })),
        bookings: bookings.map((b) => ({
          ...b,
          dietaryTags: JSON.parse(b.dietary_tags || '[]'),
          prePrepareItems: JSON.parse(b.pre_prepare_items || '[]'),
        })),
        purchaseHistory,
        walletLogs,
        rechargeRequests,
        onlineOrders,
        transfers,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 获取会员本人直推挚友与积分流水
 */
memberRouter.get(
  '/:id/referrals',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const data = await getMemberDirectReferrals(memberId);
      res.json(data);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 会员出示60秒动态会员码
 */
memberRouter.post(
  '/:id/dynamic-code',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const issued = await issueMemberDynamicCode(memberId);
      const qrDataUrl = await QRCode.toDataURL(issued.token, {
        margin: 2,
        width: 280,
        color: { dark: '#1a1510', light: '#fdf8ee' },
      });
      res.json({
        ...issued,
        qrDataUrl,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 查询会员当前待二次验证扣款的账单弹窗
 */
memberRouter.get(
  '/:id/pending-verifications',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      res.json(await getMemberPendingVerifications(memberId));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 会员手机端弹窗输入6位支付密码确认扣款
 */
memberRouter.post(
  '/:id/confirm-payment',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { verificationId, payPassword } = req.body;
      const result = await confirmPendingVerification({
        verificationId: Number(verificationId),
        memberId,
        payPassword: String(payPassword || ''),
      });
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

memberRouter.post(
  '/:id/cancel-payment',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { verificationId } = req.body;
      res.json(await cancelPendingVerification(Number(verificationId), memberId));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 会员资产转赠
 */
memberRouter.post(
  '/:id/transfer',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const senderId = Number(req.params.id);
      const { receiverIdentifier, assetType, sourceAssetId, amountOrQty, greetingMessage, payPassword } = req.body;
      const result = await transferAssetToMember({
        senderId,
        receiverIdentifier,
        assetType,
        sourceAssetId: sourceAssetId ? Number(sourceAssetId) : undefined,
        amountOrQty: Number(amountOrQty),
        greetingMessage,
        payPassword: String(payPassword || ''),
      });
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 后台授权员工为会员直接储值入账（严禁会员端未支付回调直接加款）
 */
memberRouter.post(
  '/:id/recharge',
  requireStaffPermission('members', 'pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { principalAmount, bonusAmount, campaignId, paymentChannel } = req.body;
      const principal = Number(principalAmount || 0);
      if (principal <= 0) {
        return res.status(400).json({ error: '请输入有效的储值金额' });
      }

      const result = await rechargeMember({
        memberId,
        principalAmount: principal,
        bonusAmount: bonusAmount !== undefined ? Number(bonusAmount) : undefined,
        campaignId: campaignId ? Number(campaignId) : undefined,
        paymentChannel: paymentChannel || 'WECHAT',
        operatorName: req.authUser?.name || '执事收银',
      });

      if (principal >= 50000 || result.balancePrincipal >= 80000) {
        await db.run("UPDATE members SET level = 'BLACK' WHERE id = ?", [memberId]);
      }

      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 会员端发起线上储值申请单（写入 PENDING 状态待收银/网关异步回调确认后入账）
 */
memberRouter.post(
  '/:id/recharge-request',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { principalAmount, campaignId, paymentChannel, remark } = req.body;
      const principal = Number(principalAmount || 0);
      if (!Number.isFinite(principal) || principal <= 0) {
        return res.status(400).json({ error: '请输入有效的储值本金金额' });
      }

      const member = await db.get<any>('SELECT id, name, member_no FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      let matchedCampaign: any = null;
      if (campaignId) {
        matchedCampaign = await db.get<any>(
          "SELECT * FROM campaigns WHERE id = ? AND is_active = 1 AND campaign_type = 'RECHARGE_PROMO'",
          [Number(campaignId)]
        );
      }
      if (!matchedCampaign) {
        matchedCampaign = await db.get<any>(
          `SELECT * FROM campaigns
           WHERE campaign_type = 'RECHARGE_PROMO' AND is_active = 1 AND threshold_amount <= ?
           ORDER BY threshold_amount DESC LIMIT 1`,
          [principal]
        );
      }

      const expectedBonus = matchedCampaign ? Number(matchedCampaign.bonus_cash || 0) : 0;
      const requestNo = generateBizNo('RCG');
      const channel = String(paymentChannel || 'WECHAT').toUpperCase();

      const ins = await db.run(
        `INSERT INTO recharge_requests (request_no, member_id, principal_amount, bonus_amount, campaign_id, payment_channel, status, remark)
         VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
        [
          requestNo,
          memberId,
          principal,
          expectedBonus,
          matchedCampaign ? matchedCampaign.id : null,
          channel,
          remark || `会员线上提交 ${channel} 储值申请`,
        ]
      );

      await db.run(
        `INSERT INTO system_notifications (target_role, category, title, content, related_id)
         VALUES ('STAFF', 'RECHARGE_REQUEST', ?, ?, ?)`,
        [
          `待核销线上储值申请 · ${member.name} ¥${principal.toLocaleString()}`,
          `单号 ${requestNo}（${member.member_no}）通过 ${channel} 发起储值 ¥${principal.toLocaleString()}${
            expectedBonus > 0 ? `（预计赠礼金 ¥${expectedBonus.toLocaleString()}）` : ''
          }，请财务/收银核对收款后确认入账。`,
          Number(ins.lastInsertRowid),
        ]
      );

      const created = await db.get('SELECT * FROM recharge_requests WHERE id = ?', [ins.lastInsertRowid]);
      res.json({
        ...created,
        message: '已生成储值意向单，待执事收银台核对收款（或正式支付回调）后即时入账',
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

memberRouter.get(
  '/:id/recharge-requests',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    const memberId = Number(req.params.id);
    const rows = await db.all('SELECT * FROM recharge_requests WHERE member_id = ? ORDER BY id DESC LIMIT 20', [
      memberId,
    ]);
    res.json(rows);
  })
);

async function resetMemberPayPasswordWithSms(
  member: any,
  cleanCode: string,
  newPassword: string,
  operatorRole: string
) {
  if (!member) {
    throw new Error('未找到匹配的会员档案');
  }
  if (member.status === 'FROZEN') {
    throw new Error('该会籍当前处于冻结保护状态，请联系会所管家核验解冻');
  }
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('请输入6位短信验证码');
  }
  const nextPwd = hashPayPassword(String(newPassword || '').trim());

  const targetKey = `MEMBER:${member.id}`;
  const record = await db.get<any>(
    `SELECT * FROM sms_verify_codes
     WHERE target_key = ? AND purpose = 'SMS_RESET_PWD' AND is_used = 0 AND expire_at >= NOW()
     ORDER BY id DESC LIMIT 1`,
    [targetKey]
  );
  if (!record || record.code !== cleanCode) {
    throw new Error('短信验证码不正确或已过期');
  }

  const consumeRes = await db.run(
    'UPDATE sms_verify_codes SET is_used = 1 WHERE id = ? AND is_used = 0',
    [record.id]
  );
  if (consumeRes.changes !== 1) {
    throw new Error('短信验证码已失效，请重新获取');
  }

  await db.run(
    'UPDATE members SET pay_password_hash = ?, pay_password_salt = ?, pay_pwd_fail_count = 0 WHERE id = ?',
    [nextPwd.hash, nextPwd.salt, member.id]
  );
  await db.run(
    `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
     VALUES (?, ?, 'RESET_PAY_PWD', ?, '会员自助短信验证重设6位安全密码')`,
    [member.name || '会员本人', operatorRole, member.id]
  );
}

/**
 * 会员忘记密码：凭注册手机号 + 短信验证码重设6位安全密码并解除密码错误锁定
 */
memberRouter.post(
  '/reset-pay-password',
  asyncRoute(async (req, res) => {
    try {
      const { phone, code, newPassword } = req.body || {};
      const cleanPhone = String(phone || '').trim();
      const cleanCode = String(code || '').trim();
      if (!isValidPhone(cleanPhone)) {
        return res.status(400).json({ error: '请输入合法的11位手机号' });
      }
      const member = await db.get<any>('SELECT * FROM members WHERE phone_hash = ?', [hashRealPhone(cleanPhone)]);
      if (!member) {
        return res.status(404).json({ error: '该手机号尚未开立会籍' });
      }
      await resetMemberPayPasswordWithSms(member, cleanCode, String(newPassword || ''), 'MEMBER');
      res.json({ success: true, message: '6位安全密码已重设，请使用新密码登录与核验' });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 会员个人中心：修改6位独立支付密码（验证原密码）
 */
memberRouter.put(
  '/:id/pay-password',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { oldPassword, newPassword } = req.body;
      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      if (!verifyPayPassword(String(oldPassword || ''), member.pay_password_hash, member.pay_password_salt)) {
        return res.status(400).json({ error: '原6位支付密码验证不正确' });
      }
      const nextPwd = hashPayPassword(String(newPassword || ''));
      await db.run(
        'UPDATE members SET pay_password_hash = ?, pay_password_salt = ?, pay_pwd_fail_count = 0 WHERE id = ?',
        [nextPwd.hash, nextPwd.salt, memberId]
      );
      res.json({ success: true, message: '6位独立安全支付密码已更新' });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 已登录会员忘记原密码：凭短信验证码重设6位支付密码
 */
memberRouter.post(
  '/:id/reset-pay-password-by-sms',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { code, newPassword } = req.body || {};
      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      await resetMemberPayPasswordWithSms(
        member,
        String(code || '').trim(),
        String(newPassword || ''),
        req.authUser?.role || 'MEMBER'
      );
      res.json({ success: true, message: '6位独立安全支付密码已通过短信核验重设' });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 更新会员本人饮食禁忌档案与个人资料设定
 */
memberRouter.put(
  '/:id/preferences',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      const existing = JSON.parse(member.dietary_preferences || '{"tags":[],"notes":""}');
      const {
        name,
        dietaryTags,
        dietaryNotes,
        honorific,
        birthday,
        city,
        teaPreference,
        verifyPreference,
      } = req.body;

      if (name && String(name).trim()) {
        await db.run('UPDATE members SET name = ? WHERE id = ?', [String(name).trim(), memberId]);
      }

      const nextPref = {
        tags: dietaryTags !== undefined ? dietaryTags : existing.tags || [],
        notes: dietaryNotes !== undefined ? dietaryNotes : existing.notes || '',
        honorific: honorific !== undefined ? honorific : existing.honorific || '阁下',
        birthday: birthday !== undefined ? birthday : existing.birthday || '',
        city: city !== undefined ? city : existing.city || '',
        teaPreference: teaPreference !== undefined ? teaPreference : existing.teaPreference || '',
        verifyPreference: verifyPreference !== undefined ? verifyPreference : existing.verifyPreference || 'MOBILE_POPUP',
      };

      await db.run('UPDATE members SET dietary_preferences = ? WHERE id = ?', [
        JSON.stringify(nextPref),
        memberId,
      ]);
      res.json({ success: true, dietaryPreferences: nextPref });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 获取微信公众号网页授权链接与当前通道模式
 */
memberRouter.get(
  '/wechat/auth-url',
  asyncRoute(async (req, res) => {
    const rt = await getGatewayRuntimeConfig('WECHAT_MP');
    const redirectUri = String(req.query.redirectUri || '').trim();
    const state = String(req.query.state || 'LANTING_WX_AUTH').trim() || 'LANTING_WX_AUTH';
    const isLive = rt.mode !== 'SIMULATED' && Boolean(rt.config.appId) && Boolean(rt.config.appSecret);
    const scope = String(rt.config.oauthScope || 'snsapi_base');
    const authUrl =
      rt.isEnabled && isLive && redirectUri
        ? `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${encodeURIComponent(
            String(rt.config.appId)
          )}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(
            scope
          )}&state=${encodeURIComponent(state)}#wechat_redirect`
        : null;

    res.json({
      enabled: rt.isEnabled,
      ready: rt.isEnabled && isLive,
      mode: rt.mode,
      scope,
      autoLoginEnabled: rt.config.autoLoginEnabled !== false,
      authUrl,
    });
  })
);

/**
 * 微信自动登录 / OAuth code 登录
 */
memberRouter.post(
  '/wechat/login',
  asyncRoute(async (req, res) => {
    try {
      const { code, wxOpenId, wxUnionId } = req.body || {};
      const identity = await resolveWechatIdentity({ code, wxOpenId, wxUnionId });
      let member = await db.get<any>('SELECT * FROM members WHERE wx_openid = ?', [identity.openId]);
      if (!member && identity.unionId) {
        member = await db.get<any>('SELECT * FROM members WHERE wx_unionid = ?', [identity.unionId]);
      }

      if (!member) {
        const wxBindToken = signWxBindToken(identity.openId, identity.unionId);
        return res.json({
          bound: false,
          mode: identity.mode,
          wxBindToken,
          wxOpenIdMasked: maskOpenId(identity.openId),
        });
      }

      if (member.status === 'FROZEN') {
        return res.status(403).json({ error: '该会籍当前处于冻结保护状态，请联系会所管家核验解冻' });
      }

      const token = signAuthToken({ role: 'MEMBER', id: member.id, name: member.name });
      return res.json({
        bound: true,
        mode: identity.mode,
        token,
        member: sanitizeMemberForClient(member),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 微信小程序 code2Session 登录（支持后台切换 SIMULATED / LIVE，支持返回未绑定 wxBindToken）
 */
memberRouter.post(
  '/wechat-miniapp/login',
  asyncRoute(async (req, res) => {
    try {
      const miniCfg = await getGatewayRuntimeConfig('WECHAT_MINIAPP');
      if (!miniCfg.isEnabled) {
        return res.status(403).json({ error: '微信小程序接入通道已停用' });
      }
      const { code, wxOpenId, wxUnionId } = req.body || {};
      const isLive =
        miniCfg.mode !== 'SIMULATED' && Boolean(miniCfg.config.appId) && Boolean(miniCfg.config.appSecret);

      let openId = '';
      let unionId: string | null = null;
      if (isLive) {
        const cleanCode = String(code || '').trim();
        if (!cleanCode) return res.status(400).json({ error: '缺少微信小程序 wx.login code' });
        const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(
          String(miniCfg.config.appId)
        )}&secret=${encodeURIComponent(String(miniCfg.config.appSecret))}&js_code=${encodeURIComponent(
          cleanCode
        )}&grant_type=authorization_code`;
        const resp = await fetch(url);
        const data = (await resp.json()) as any;
        if (!resp.ok || data.errcode || !data.openid) {
          throw new Error(`微信小程序登录核验失败：${data?.errmsg || data?.errcode || '请重新打开小程序重试'}`);
        }
        openId = String(data.openid);
        unionId = data.unionid ? String(data.unionid) : null;
      } else {
        const raw = String(wxOpenId || code || '').trim();
        if (!raw) return res.status(400).json({ error: '缺少模拟小程序身份标识' });
        openId = raw.slice(0, 120);
        unionId = wxUnionId ? String(wxUnionId).trim().slice(0, 120) : null;
      }

      let member = await db.get<any>('SELECT * FROM members WHERE wx_openid = ?', [openId]);
      if (!member && unionId) {
        member = await db.get<any>('SELECT * FROM members WHERE wx_unionid = ?', [unionId]);
      }

      if (!member) {
        const wxBindToken = signWxBindToken(openId, unionId);
        return res.json({
          bound: false,
          mode: isLive ? miniCfg.mode : 'SIMULATED',
          wxBindToken,
          wxOpenIdMasked: maskOpenId(openId),
        });
      }

      if (member.status === 'FROZEN') {
        return res.status(403).json({ error: '该会籍当前处于冻结保护状态，请联系会所管家核验解冻' });
      }

      const token = signAuthToken({ role: 'MEMBER', id: member.id, name: member.name });
      res.json({
        bound: true,
        mode: isLive ? miniCfg.mode : 'SIMULATED',
        token,
        member: sanitizeMemberForClient(member),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 微信小程序「手机号一键登录」（getPhoneNumber phoneCode + 可选 loginCode/inviteCode）
 */
memberRouter.post(
  '/wechat-miniapp/phone-login',
  asyncRoute(async (req, res) => {
    try {
      const miniCfg = await getGatewayRuntimeConfig('WECHAT_MINIAPP');
      const policy = await getGatewayRuntimeConfig('AUTH_LOGIN_POLICY');
      if (
        !miniCfg.isEnabled ||
        miniCfg.config.phoneQuickLoginEnabled === false ||
        policy.config.miniappQuickLoginEnabled === false
      ) {
        return res.status(403).json({ error: '后台已关闭微信小程序手机号一键登录功能' });
      }

      const { phoneCode, loginCode, simPhone, wxOpenId, wxUnionId, name, inviteCode } = req.body || {};
      const isLive =
        miniCfg.mode !== 'SIMULATED' && Boolean(miniCfg.config.appId) && Boolean(miniCfg.config.appSecret);

      let resolvedPhone = '';
      let openId = String(wxOpenId || '').trim();
      let unionId: string | null = wxUnionId ? String(wxUnionId).trim() : null;

      if (isLive) {
        if (!phoneCode) {
          return res.status(400).json({ error: '缺少小程序手机号授权凭证 phoneCode' });
        }
        // 1. 获取小程序全局 access_token
        const tokenResp = await fetch(
          `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(
            String(miniCfg.config.appId)
          )}&secret=${encodeURIComponent(String(miniCfg.config.appSecret))}`
        );
        const tokenData = (await tokenResp.json()) as any;
        if (!tokenResp.ok || !tokenData.access_token) {
          throw new Error(`获取微信凭证失败：${tokenData?.errmsg || '请检查小程序 AppID/AppSecret 配置'}`);
        }
        // 2. 通过 phoneCode 换取用户手机号
        const phoneResp = await fetch(
          `https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(
            String(tokenData.access_token)
          )}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: String(phoneCode) }),
          }
        );
        const phoneData = (await phoneResp.json()) as any;
        const pureNumber = phoneData?.phone_info?.purePhoneNumber || phoneData?.phone_info?.phoneNumber || '';
        if (!phoneResp.ok || phoneData.errcode !== 0 || !isValidPhone(String(pureNumber))) {
          throw new Error(`微信手机号获取失败：${phoneData?.errmsg || '仅支持中国大陆11位手机号'}`);
        }
        resolvedPhone = String(pureNumber).trim();

        // 3. 若传了 loginCode，同步换取小程序 openid/unionid 以便自动绑定
        if (loginCode) {
          const sessResp = await fetch(
            `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(
              String(miniCfg.config.appId)
            )}&secret=${encodeURIComponent(String(miniCfg.config.appSecret))}&js_code=${encodeURIComponent(
              String(loginCode)
            )}&grant_type=authorization_code`
          );
          const sessData = (await sessResp.json()) as any;
          if (sessData?.openid) {
            openId = String(sessData.openid);
            unionId = sessData.unionid ? String(sessData.unionid) : unionId;
          }
        }
      } else {
        resolvedPhone = String(simPhone || '').trim();
        if (!isValidPhone(resolvedPhone)) {
          return res.status(400).json({ error: '模拟模式请传入合法的11位手机号 simPhone' });
        }
      }

      const pHash = hashRealPhone(resolvedPhone);
      let member = await db.get<any>('SELECT * FROM members WHERE phone_hash = ?', [pHash]);
      let isNewMember = false;

      if (!member) {
        if (miniCfg.config.autoRegisterEnabled === false) {
          return res.status(404).json({ error: '未找到该手机号对应的会籍，且后台未开启一键自动入会' });
        }
        isNewMember = true;
        const defaultLevel = miniCfg.config.defaultLevel === 'BLACK' ? 'BLACK' : 'GOLD';
        const initialPwd = hashPayPassword('123456');
        const obfPhone = obfuscatePhone(resolvedPhone);
        const last3 = resolvedPhone.slice(-3);
        const memberNo = generateBizNo('VIP').slice(0, 12);
        const cleanName = String(name || '').trim() || `贵宾${last3}`;

        member = await withTransaction(async () => {
          let refId: number | null = null;
          let refPath = '/';
          if (inviteCode) {
            const ref = await db.get<any>(
              'SELECT id, referrer_path FROM members WHERE member_no = ? OR CAST(id AS CHAR) = ?',
              [String(inviteCode).trim(), String(inviteCode).trim()]
            );
            if (ref) {
              refId = ref.id;
              refPath = `${ref.referrer_path}${ref.id}/`;
            }
          }
          const ins = await db.run(
            `INSERT INTO members (member_no, name, phone_obfuscated, phone_hash, phone_last3, level, pay_password_hash, pay_password_salt, referrer_id, referrer_path)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [memberNo, cleanName, obfPhone, pHash, last3, defaultLevel, initialPwd.hash, initialPwd.salt, refId, refPath]
          );
          const newId = Number(ins.lastInsertRowid);
          await grantNewMemberCampaignReward(newId, '微信小程序一键入会礼');
          return db.get<any>('SELECT * FROM members WHERE id = ?', [newId]);
        });
      }

      if (member.status === 'FROZEN') {
        return res.status(403).json({ error: '该会籍当前处于冻结保护状态，请联系会所管家核验解冻' });
      }

      if (openId) {
        const occupied = await db.get<any>('SELECT id FROM members WHERE wx_openid = ? AND id <> ?', [
          openId,
          member.id,
        ]);
        if (!occupied) {
          member = await bindWechatIdentityToMember(member.id, openId, unionId);
        }
      }

      const token = signAuthToken({ role: 'MEMBER', id: member.id, name: member.name });
      res.json({
        isNewMember,
        mode: isLive ? miniCfg.mode : 'SIMULATED',
        token,
        member: sanitizeMemberForClient(member),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 已登录会员绑定微信号
 */
memberRouter.post(
  '/:id/wechat/bind',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      const { code, wxOpenId, wxUnionId, wxBindToken } = req.body || {};
      const identity = await resolveWechatIdentity({ code, wxOpenId, wxUnionId, wxBindToken });
      const updated = await bindWechatIdentityToMember(memberId, identity.openId, identity.unionId);
      res.json({
        success: true,
        mode: identity.mode,
        member: sanitizeMemberForClient(updated),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 已登录会员解除微信绑定
 */
memberRouter.post(
  '/:id/wechat/unbind',
  requireMemberSelfOrStaff,
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      await db.run('UPDATE members SET wx_openid = NULL, wx_unionid = NULL WHERE id = ?', [memberId]);
      const updated = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      res.json({
        success: true,
        member: sanitizeMemberForClient(updated),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

export function sanitizeMemberForClient(m: any) {
  return {
    id: m.id,
    memberNo: m.member_no,
    name: m.name,
    maskedPhone: maskDisplayPhone(m.phone_obfuscated),
    phoneObfuscated: m.phone_obfuscated,
    phoneLast3: m.phone_last3,
    level: m.level,
    balancePrincipal: m.balance_principal,
    balanceBonus: m.balance_bonus,
    totalBalance: Number((m.balance_principal + m.balance_bonus).toFixed(2)),
    pointsBalance: m.points_balance,
    pointsTotalEarned: m.points_total_earned,
    creditLimit: m.credit_limit,
    creditUsed: m.credit_used,
    dietaryPreferences: JSON.parse(m.dietary_preferences || '{"tags":[],"notes":""}'),
    tags: JSON.parse(m.tags || '[]'),
    referrerId: m.referrer_id,
    status: m.status || 'ACTIVE',
    payPwdFailCount: Number(m.pay_pwd_fail_count || 0),
    wxBound: Boolean(m.wx_openid),
    wxOpenidMasked: maskOpenId(m.wx_openid),
    createdAt: m.created_at,
  };
}
