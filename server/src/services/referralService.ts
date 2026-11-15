import { db, withTransaction } from '../db/database';
import { maskDisplayPhone } from '../utils/phoneCipher';

export interface ReferralRule {
  id: number;
  rule_code: string;
  trigger_stage: string;
  category_scope: string;
  self_ratio: number;
  level1_ratio: number;
  points_to_rmb_rate: number;
  max_deduct_percent: number;
  is_active: number;
}

/**
 * 获取各业务品类对应的有效积分规则
 * 若后台显式停用某品类或全局规则（is_active = 0），则尊重停用配置返回零比例，不再隐式回退内置默认值。
 */
export function getRuleForCategory(category: string): ReferralRule {
  const specific = db
    .prepare('SELECT * FROM referral_configs WHERE category_scope = ? LIMIT 1')
    .get(category) as ReferralRule | undefined;
  if (specific) {
    if (specific.is_active === 1) return specific;
    return {
      ...specific,
      self_ratio: 0,
      level1_ratio: 0,
      points_to_rmb_rate: 0,
      max_deduct_percent: 0,
    };
  }

  const allRow = db
    .prepare("SELECT * FROM referral_configs WHERE category_scope = 'ALL' LIMIT 1")
    .get() as ReferralRule | undefined;
  if (allRow) {
    if (allRow.is_active === 1) return allRow;
    return {
      ...allRow,
      self_ratio: 0,
      level1_ratio: 0,
      points_to_rmb_rate: 0,
      max_deduct_percent: 0,
    };
  }

  return {
    id: 0,
    rule_code: 'BUILTIN',
    trigger_stage: 'ON_CONSUME',
    category_scope: 'ALL',
    self_ratio: 0.01,
    level1_ratio: 0.05,
    points_to_rmb_rate: 1.0,
    max_deduct_percent: 1.0,
    is_active: 1,
  };
}

/**
 * 订单结账后执行积分计算（严格仅做一级直推分销）
 * - 本人消费获 self_ratio 积分
 * - 若消费会员存在直接推荐人 (referrer_id)，仅直接推荐人获 level1_ratio 积分
 * - 直接推荐人的上级（二级及以上）绝对不获得任何积分
 */
export function awardPointsForOrder(orderId: number): {
  selfPoints: number;
  level1Points: number;
  referrerId: number | null;
} {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
  if (!order || order.order_type === 'POINTS_EXCHANGE') {
    return { selfPoints: 0, level1Points: 0, referrerId: null };
  }

  const consumer = db.prepare('SELECT id, name, referrer_id, points_balance FROM members WHERE id = ?').get(order.member_id) as any;
  if (!consumer) return { selfPoints: 0, level1Points: 0, referrerId: null };

  // 实际计分金额 = 订单总额 - 折扣 - 积分抵扣部分（积分抵扣部分不再套娃生积分）
  const effectiveRatioFactor =
    order.total_amount > 0
      ? Math.max(0, order.total_amount - order.discount_amount - order.points_deduct_amount) / order.total_amount
      : 0;

  if (effectiveRatioFactor <= 0) {
    return { selfPoints: 0, level1Points: 0, referrerId: consumer.referrer_id || null };
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId) as any[];
  let totalSelfPoints = 0;
  let totalL1Points = 0;

  const updateItemStmt = db.prepare('UPDATE order_items SET earned_self_points = ?, earned_l1_points = ? WHERE id = ?');

  for (const item of items) {
    const rule = getRuleForCategory(item.category);
    const netItemAmount = item.subtotal_amount * effectiveRatioFactor;
    const selfPts = Math.floor(netItemAmount * rule.self_ratio);
    const l1Pts = consumer.referrer_id ? Math.floor(netItemAmount * rule.level1_ratio) : 0;

    totalSelfPoints += selfPts;
    totalL1Points += l1Pts;
    updateItemStmt.run(selfPts, l1Pts, item.id);
  }

  // 发放本人消费积分
  if (totalSelfPoints > 0) {
    const newBal = consumer.points_balance + totalSelfPoints;
    db.prepare('UPDATE members SET points_balance = ?, points_total_earned = points_total_earned + ? WHERE id = ?').run(
      newBal,
      totalSelfPoints,
      consumer.id
    );
    db.prepare(
      `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, related_order_id, remark)
       VALUES (?, ?, 0, 'EARN_CONSUME', ?, ?, ?, 0, ?, ?)`
    ).run(
      consumer.id,
      consumer.id,
      totalSelfPoints,
      newBal,
      order.total_amount - order.points_deduct_amount,
      orderId,
      `会所消费订单 ${order.order_no} 自购积分`
    );
  }

  // 严格仅发放一级直推推荐人积分
  if (consumer.referrer_id && totalL1Points > 0) {
    const referrer = db.prepare('SELECT id, name, points_balance FROM members WHERE id = ?').get(consumer.referrer_id) as any;
    if (referrer) {
      const refNewBal = referrer.points_balance + totalL1Points;
      db.prepare('UPDATE members SET points_balance = ?, points_total_earned = points_total_earned + ? WHERE id = ?').run(
        refNewBal,
        totalL1Points,
        referrer.id
      );
      db.prepare(
        `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, related_order_id, remark)
         VALUES (?, ?, 1, 'EARN_REFERRAL_L1', ?, ?, ?, 0, ?, ?)`
      ).run(
        referrer.id,
        consumer.id,
        totalL1Points,
        refNewBal,
        order.total_amount - order.points_deduct_amount,
        orderId,
        `挚友「${consumer.name}」到店消费引荐礼遇积分`
      );
    }
  }

  return {
    selfPoints: totalSelfPoints,
    level1Points: totalL1Points,
    referrerId: consumer.referrer_id || null,
  };
}

/**
 * 退单/撤单积分自动冲正（防财务套利漏洞）
 */
export function revokePointsForOrder(orderId: number, reason = '订单退单撤单'): void {
  const logs = db
    .prepare("SELECT * FROM points_logs WHERE related_order_id = ? AND type IN ('EARN_CONSUME', 'EARN_REFERRAL_L1')")
    .all(orderId) as any[];

  for (const log of logs) {
    if (log.points_change <= 0) continue;
    const member = db.prepare('SELECT id, points_balance FROM members WHERE id = ?').get(log.member_id) as any;
    if (!member) continue;
    // 允许出现负值（待后续补扣），确保无法靠“先抵扣积分再退单”套利
    const afterBal = member.points_balance - log.points_change;
    db.prepare('UPDATE members SET points_balance = ? WHERE id = ?').run(afterBal, member.id);
    db.prepare(
      `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, related_order_id, remark)
       VALUES (?, ?, ?, 'REVOKE', ?, ?, ?, 0, ?, ?)`
    ).run(
      member.id,
      log.source_member_id,
      log.referral_level,
      -log.points_change,
      afterBal,
      log.base_amount,
      orderId,
      `${reason}：自动冲正原积分`
    );
  }
}

/**
 * 【会员端专用】严格视野隔离的直推信息查询
 * 规则：A 只能看到自己直接推荐的 B；B 推荐的 C，A 完全无法看到任何存在与行为。
 */
export function getMemberDirectReferrals(memberId: number) {
  const directList = db
    .prepare(
      `SELECT id, member_no, name, phone_obfuscated, level, created_at
       FROM members
       WHERE referrer_id = ?
       ORDER BY id DESC`
    )
    .all(memberId) as any[];

  // 为每个直推好友汇总他为当前会员带来的总积分
  const ptsBySource = db
    .prepare(
      `SELECT source_member_id, COALESCE(SUM(points_change), 0) as contributed_points
       FROM points_logs
       WHERE member_id = ? AND referral_level = 1 AND type IN ('EARN_REFERRAL_L1', 'REVOKE')
       GROUP BY source_member_id`
    )
    .all(memberId) as any[];

  const ptsMap = new Map<number, number>();
  for (const row of ptsBySource) {
    ptsMap.set(row.source_member_id, row.contributed_points);
  }

  const sanitizedFriends = directList.map((f) => ({
    id: f.id,
    memberNo: f.member_no,
    name: f.name,
    maskedPhone: maskDisplayPhone(f.phone_obfuscated),
    level: f.level,
    joinedAt: f.created_at,
    contributedPoints: ptsMap.get(f.id) || 0,
    // 注意：绝不返回 f 的任何下级人数或 f 自己的消费明细！
  }));

  // 仅查询自己获得的积分流水（本人 + 一级直推）
  const myPointsLogs = db
    .prepare(
      `SELECT pl.id, pl.type, pl.referral_level, pl.points_change, pl.points_after, pl.remark, pl.created_at,
              sm.name as source_member_name
       FROM points_logs pl
       LEFT JOIN members sm ON pl.source_member_id = sm.id
       WHERE pl.member_id = ?
       ORDER BY pl.id DESC
       LIMIT 50`
    )
    .all(memberId) as any[];

  return {
    directFriends: sanitizedFriends,
    directCount: sanitizedFriends.length,
    pointsLogs: myPointsLogs,
  };
}

/**
 * 【后台超管专用】获取会所完整全链路族谱关系树
 * 系统记录完整关联链路（如 我 -> A -> B -> C），仅管理者在后台可见分析，前台会员端完全隔离
 */
export function getAdminFullReferralTree() {
  const members = db
    .prepare(
      `SELECT m.id, m.member_no, m.name, m.phone_obfuscated, m.level, m.referrer_id, m.referrer_path,
              m.balance_principal, m.balance_bonus, m.points_balance, m.created_at,
              COALESCE((SELECT SUM(total_amount) FROM orders o WHERE o.member_id = m.id AND o.pay_status != 'REFUNDED'), 0) as self_total_spend
       FROM members m
       ORDER BY m.id ASC`
    )
    .all() as any[];

  const nodeMap = new Map<number, any>();
  const roots: any[] = [];

  for (const m of members) {
    nodeMap.set(m.id, {
      id: m.id,
      memberNo: m.member_no,
      name: m.name,
      phoneObfuscated: m.phone_obfuscated,
      level: m.level,
      referrerId: m.referrer_id,
      referrerPath: m.referrer_path,
      selfTotalSpend: m.self_total_spend,
      pointsBalance: m.points_balance,
      children: [],
    });
  }

  for (const node of nodeMap.values()) {
    if (node.referrerId && nodeMap.has(node.referrerId)) {
      nodeMap.get(node.referrerId).children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}
