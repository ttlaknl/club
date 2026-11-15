import { Router } from 'express';
import QRCode from 'qrcode';
import { db, withTransaction } from '../db/database';
import { hashRealPhone, isValidPhone, maskDisplayPhone, obfuscatePhone } from '../utils/phoneCipher';
import { generateBizNo, hashPayPassword, signAuthToken, verifyPayPassword } from '../utils/security';
import { dispatchSmsSecurely } from '../utils/smsGateway';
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
import { requireAuth, requireMemberSelfOrStaff } from '../middleware/authMiddleware';

export const memberRouter = Router();

/**
 * 会员端登录（凭11位手机号或会籍编号 + 6位安全密码验证登录）
 */
memberRouter.post('/login', (req, res) => {
  try {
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
      member = db.prepare('SELECT * FROM members WHERE phone_hash = ?').get(pHash);
    } else {
      member = db.prepare('SELECT * FROM members WHERE member_no = ?').get(rawAccount.toUpperCase());
    }

    if (!member) {
      return res.status(404).json({ error: '未找到该会员档案，请先注册或联系会所专属管家' });
    }
    if (member.status === 'FROZEN') {
      return res.status(403).json({ error: '该会籍当前处于冻结保护状态，请联系会所管家核验解冻' });
    }

    if (!verifyPayPassword(rawPwd, member.pay_password_hash, member.pay_password_salt)) {
      return res.status(401).json({ error: '手机号或6位安全密码验证不正确' });
    }

    const token = signAuthToken({ role: 'MEMBER', id: member.id, name: member.name });
    return res.json({
      token,
      member: sanitizeMemberForClient(member),
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 获取当前已登录会员本人的会籍档案
 */
memberRouter.get('/me', requireAuth, (req, res) => {
  if (!req.authUser || req.authUser.role !== 'MEMBER') {
    return res.status(403).json({ error: '仅限会员账号访问' });
  }
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(req.authUser.id);
  if (!member) {
    return res.status(404).json({ error: '会员档案不存在' });
  }
  res.json(sanitizeMemberForClient(member));
});

/**
 * 发送安全验证短信（数据库仅存加密混淆号，短信服务底层内存瞬态还原真实手机号投递）
 */
memberRouter.post('/send-sms-code', (req, res) => {
  try {
    const { memberId, phone } = req.body;
    let member: any;
    if (memberId) {
      member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
    } else if (phone && isValidPhone(phone)) {
      member = db.prepare('SELECT * FROM members WHERE phone_hash = ?').get(hashRealPhone(phone));
    }
    if (!member) return res.status(404).json({ error: '会员不存在' });

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const smsRes = dispatchSmsSecurely(member.phone_obfuscated, 'SMS_VERIFY_CODE', { code });

    res.json({
      message: '验证码已通过隐私安全网关投递至您的手机',
      smsDispatch: smsRes,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 根据引荐链接参数（会籍号如 VIP-0001 或 ID）查询引荐人信息
 */
memberRouter.get('/by-invite/:code', (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!code) return res.status(400).json({ error: '无效的引荐链接参数' });
  const ref = db
    .prepare('SELECT id, member_no, name, level FROM members WHERE member_no = ? OR CAST(id AS TEXT) = ?')
    .get(code, code) as any;
  if (!ref) return res.status(404).json({ error: '未找到对应的引荐人信息' });
  res.json({
    id: ref.id,
    memberNo: ref.member_no,
    name: ref.name,
    level: ref.level,
  });
});

/**
 * 会员自主注册开通会籍（自动锁定一级推荐人及族谱全路径）
 */
memberRouter.post('/register', (req, res) => {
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
    const exists = db.prepare('SELECT id FROM members WHERE phone_hash = ?').get(pHash);
    if (exists) {
      return res.status(400).json({ error: '该手机号已开通会籍，请直接登录' });
    }

    const pwdObj = hashPayPassword(cleanPwd);
    const obfPhone = obfuscatePhone(cleanPhone);
    const last3 = cleanPhone.slice(-3);

    const newMember = withTransaction(() => {
      let refId: number | null = null;
      let refPath = '/';
      let ref: any = null;
      if (referrerId) {
        ref = db.prepare('SELECT id, referrer_path FROM members WHERE id = ?').get(Number(referrerId));
      } else if (inviteCode) {
        const code = String(inviteCode).trim();
        ref = db
          .prepare('SELECT id, referrer_path FROM members WHERE member_no = ? OR CAST(id AS TEXT) = ?')
          .get(code, code);
      }
      if (ref) {
        refId = ref.id;
        refPath = `${ref.referrer_path}${ref.id}/`;
      }
      const memberNo = generateBizNo('VIP').slice(0, 12);
      const info = db
        .prepare(
          `INSERT INTO members (member_no, name, phone_obfuscated, phone_hash, phone_last3, level, pay_password_hash, pay_password_salt, referrer_id, referrer_path)
           VALUES (?, ?, ?, ?, ?, 'GOLD', ?, ?, ?, ?)`
        )
        .run(memberNo, cleanName, obfPhone, pHash, last3, pwdObj.hash, pwdObj.salt, refId, refPath);

      const newId = Number(info.lastInsertRowid);
      grantNewMemberCampaignReward(newId, '会员自主注册入会礼');
      return db.prepare('SELECT * FROM members WHERE id = ?').get(newId);
    });

    const token = signAuthToken({ role: 'MEMBER', id: (newMember as any).id, name: cleanName });
    res.json({ token, member: sanitizeMemberForClient(newMember) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 获取会所品牌与店名配置（供会员端同步展示自定义店名与Logo）
 */
memberRouter.get('/club-settings', (_req, res) => {
  const row = db.prepare('SELECT * FROM club_settings WHERE id = 1').get();
  res.json(row || {});
});

/**
 * 获取当前启用中的营销活动（储值满赠礼金/积分/礼品等）
 */
memberRouter.get('/campaigns', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM campaigns WHERE is_active = 1 ORDER BY threshold_amount ASC, id ASC')
    .all();
  res.json(rows);
});

/**
 * 获取会员个人中心完整画像（余额、积分、存酒存茶、雪茄寄养、品鉴手账、转赠记录、购酒茶历史）
 */
memberRouter.get('/:id/overview', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
    if (!member) return res.status(404).json({ error: '会员不存在' });

    const custodies = db
      .prepare('SELECT * FROM custody_items WHERE member_id = ? ORDER BY id DESC')
      .all(memberId) as any[];

    const custodyLogs = db
      .prepare(
        `SELECT cl.*, ci.item_name, ci.unit
         FROM custody_logs cl
         JOIN custody_items ci ON cl.custody_id = ci.id
         WHERE cl.member_id = ? ORDER BY cl.id DESC LIMIT 30`
      )
      .all(memberId);

    const cigars = db
      .prepare('SELECT * FROM cigar_custodies WHERE member_id = ? ORDER BY id DESC')
      .all(memberId) as any[];

    const cigarCareLogs = db
      .prepare(
        `SELECT cl.*, cc.cigar_name
         FROM cigar_care_logs cl
         JOIN cigar_custodies cc ON cl.cigar_custody_id = cc.id
         WHERE cl.member_id = ? ORDER BY cl.id DESC LIMIT 30`
      )
      .all(memberId);

    const tastingNotes = db
      .prepare('SELECT * FROM cigar_tasting_notes WHERE member_id = ? ORDER BY id DESC')
      .all(memberId) as any[];

    const bookings = db
      .prepare(
        `SELECT b.*, v.name as venue_name
         FROM bookings b
         JOIN venues v ON b.venue_id = v.id
         WHERE b.member_id = ? ORDER BY b.booking_date DESC, b.id DESC LIMIT 20`
      )
      .all(memberId) as any[];

    const purchaseHistory = db
      .prepare(
        `SELECT oi.*, o.order_no, o.created_at, o.pay_status
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         WHERE oi.member_id = ? AND o.pay_status != 'REFUNDED'
         ORDER BY oi.id DESC LIMIT 40`
      )
      .all(memberId);

    const walletLogs = db
      .prepare('SELECT * FROM wallet_logs WHERE member_id = ? ORDER BY id DESC LIMIT 30')
      .all(memberId);

    const transfers = db
      .prepare(
        `SELECT at.*, sm.name as sender_name, rm.name as receiver_name
         FROM asset_transfers at
         JOIN members sm ON at.sender_id = sm.id
         JOIN members rm ON at.receiver_id = rm.id
         WHERE at.sender_id = ? OR at.receiver_id = ?
         ORDER BY at.id DESC LIMIT 30`
      )
      .all(memberId, memberId);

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
      transfers,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 获取会员本人直推挚友与积分流水（严格视野隔离：A仅看B，绝对看不到C）
 */
memberRouter.get('/:id/referrals', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const data = getMemberDirectReferrals(memberId);
    res.json(data);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 会员出示60秒动态会员码（防截屏、一码一用）
 */
memberRouter.post('/:id/dynamic-code', requireMemberSelfOrStaff, async (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const issued = issueMemberDynamicCode(memberId);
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
});

/**
 * 查询会员当前待二次验证扣款的账单弹窗
 */
memberRouter.get('/:id/pending-verifications', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    res.json(getMemberPendingVerifications(memberId));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 会员手机端弹窗输入6位支付密码确认扣款
 */
memberRouter.post('/:id/confirm-payment', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const { verificationId, payPassword } = req.body;
    const result = confirmPendingVerification({
      verificationId: Number(verificationId),
      memberId,
      payPassword: String(payPassword || ''),
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

memberRouter.post('/:id/cancel-payment', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const { verificationId } = req.body;
    res.json(cancelPendingVerification(Number(verificationId), memberId));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 会员资产转赠（储值余额、存酒/存茶、寄养雪茄过户，需验证6位支付密码）
 */
memberRouter.post('/:id/transfer', requireMemberSelfOrStaff, (req, res) => {
  try {
    const senderId = Number(req.params.id);
    const { receiverIdentifier, assetType, sourceAssetId, amountOrQty, greetingMessage, payPassword } = req.body;
    const result = transferAssetToMember({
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
});

/**
 * 会员端在线自助储值（严控活动赠金由服务端计算，禁止前端篡改 bonusAmount）
 */
memberRouter.post('/:id/recharge', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const { principalAmount, bonusAmount, campaignId, paymentChannel } = req.body;
    const principal = Number(principalAmount || 0);
    if (principal <= 0) {
      return res.status(400).json({ error: '请输入有效的储值金额' });
    }

    const isStaff = req.authUser?.role === 'STAFF' || req.authUser?.role === 'SUPER_ADMIN';

    const result = rechargeMember({
      memberId,
      principalAmount: principal,
      bonusAmount: isStaff && bonusAmount !== undefined ? Number(bonusAmount) : undefined,
      campaignId: campaignId ? Number(campaignId) : undefined,
      paymentChannel: paymentChannel || 'WECHAT',
      operatorName: isStaff ? req.authUser?.name || '执事收银' : '会员端自助储值',
    });

    if (principal >= 50000 || result.balancePrincipal >= 80000) {
      db.prepare("UPDATE members SET level = 'BLACK' WHERE id = ?").run(memberId);
    }

    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 会员个人中心修改6位独立支付密码
 */
memberRouter.put('/:id/pay-password', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const { oldPassword, newPassword } = req.body;
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
    if (!member) return res.status(404).json({ error: '会员不存在' });

    if (!verifyPayPassword(String(oldPassword || ''), member.pay_password_hash, member.pay_password_salt)) {
      return res.status(400).json({ error: '原6位支付密码验证不正确' });
    }
    const nextPwd = hashPayPassword(String(newPassword || ''));
    db.prepare('UPDATE members SET pay_password_hash = ?, pay_password_salt = ?, pay_pwd_fail_count = 0 WHERE id = ?').run(
      nextPwd.hash,
      nextPwd.salt,
      memberId
    );
    res.json({ success: true, message: '6位独立安全支付密码已更新' });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 更新会员本人饮食禁忌档案与个人资料设定
 */
memberRouter.put('/:id/preferences', requireMemberSelfOrStaff, (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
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
      db.prepare('UPDATE members SET name = ? WHERE id = ?').run(String(name).trim(), memberId);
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

    db.prepare('UPDATE members SET dietary_preferences = ? WHERE id = ?').run(JSON.stringify(nextPref), memberId);
    res.json({ success: true, dietaryPreferences: nextPref });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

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
    createdAt: m.created_at,
  };
}
