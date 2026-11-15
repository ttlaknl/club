import { db, withTransaction } from '../db/database';
import {
  generateBizNo,
  generateDynamicMemberCode,
  parseAndVerifyDynamicCode,
  verifyPayPassword,
} from '../utils/security';
import { awardPointsForOrder, getRuleForCategory, revokePointsForOrder } from './referralService';
import { dispatchSmsSecurely } from '../utils/smsGateway';

export interface OrderCartItem {
  productId: number;
  quantity: number;
  consumeMode: 'IN_STORE' | 'TAKEAWAY' | 'INTO_CUSTODY';
  cabinetLocation?: string;
  slotNo?: string;
}

export interface CreateOrderPayload {
  bookingId?: number;
  orderType: 'POS_CONSUME' | 'PRODUCT_BUY' | 'POINTS_EXCHANGE';
  items: OrderCartItem[];
  pointsToUse?: number;
  payChannel: 'BALANCE' | 'WECHAT' | 'ALIPAY' | 'CASH' | 'CREDIT_TAB' | 'POINTS';
  operatorName?: string;
  remark?: string;
}

/**
 * 统一活动奖励派发引擎（赠送礼金、赠送积分、赠送实物礼品出库并自动转私藏窖藏/雪茄柜）
 */
function dispatchCampaignAssets(params: {
  memberId: number;
  campaign: any;
  baseAmount: number;
  walletType?: 'RECHARGE' | 'CONSUME' | 'ADJUST';
  writeWalletForBonusOnly?: boolean;
  operatorName: string;
  remarkPrefix: string;
}) {
  const { memberId, campaign, baseAmount, writeWalletForBonusOnly, operatorName, remarkPrefix } = params;
  if (!campaign) {
    return { bonusCash: 0, bonusPoints: 0, giftSummary: '', campaignTitle: '' };
  }

  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
  if (!member) throw new Error('会员不存在');

  const bonusCash = Number(campaign.bonus_cash || 0);
  const bonusPoints = Number(campaign.bonus_points || 0);

  if (writeWalletForBonusOnly && bonusCash > 0) {
    const newBonus = Number((member.balance_bonus + bonusCash).toFixed(2));
    const totalAfter = Number((member.balance_principal + newBonus).toFixed(2));
    db.prepare('UPDATE members SET balance_bonus = ? WHERE id = ?').run(newBonus, member.id);
    db.prepare(
      `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
       VALUES (?, 'ADJUST', 0, ?, ?, 'SYSTEM', ?, ?)`
    ).run(member.id, bonusCash, totalAfter, operatorName, `${remarkPrefix}「${campaign.title}」赠送礼金 ¥${bonusCash}`);
  }

  if (writeWalletForBonusOnly && bonusPoints > 0) {
    const latest = db.prepare('SELECT points_balance, points_total_earned FROM members WHERE id = ?').get(member.id) as any;
    const nextPts = Number(latest.points_balance) + bonusPoints;
    const nextTotalPts = Number(latest.points_total_earned) + bonusPoints;
    db.prepare('UPDATE members SET points_balance = ?, points_total_earned = ? WHERE id = ?').run(
      nextPts,
      nextTotalPts,
      member.id
    );
    db.prepare(
      `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, remark)
       VALUES (?, ?, 0, 'EARN_RECHARGE', ?, ?, ?, 0, ?)`
    ).run(
      member.id,
      member.id,
      bonusPoints,
      nextPts,
      baseAmount,
      `${remarkPrefix}「${campaign.title}」获赠礼遇积分`
    );
  }

  let giftSummary = '';
  if (campaign.gift_qty > 0 && campaign.gift_name) {
    giftSummary = `赠礼「${campaign.gift_name} × ${campaign.gift_qty}」`;
    if (campaign.gift_product_id) {
      const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(campaign.gift_product_id) as any;
      if (prod) {
        const beforeStock = prod.stock_qty;
        const afterStock = Math.max(0, beforeStock - campaign.gift_qty);
        db.prepare('UPDATE products SET stock_qty = ? WHERE id = ?').run(afterStock, prod.id);
        db.prepare(
          `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
           VALUES (?, ?, ?, 'GIFT_OUT', ?, ?, ?, ?, ?, ?)`
        ).run(
          generateBizNo('INV'),
          prod.id,
          prod.name,
          -campaign.gift_qty,
          beforeStock,
          afterStock,
          prod.cost_price || 0,
          `${remarkPrefix}「${campaign.title}」赠品出库`,
          operatorName
        );

        const futureExp = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
        if (prod.category === 'TEA' || prod.category === 'WINE') {
          db.prepare(
            `INSERT INTO custody_items (custody_no, member_id, item_type, item_name, vintage_spec, cabinet_location, initial_qty, remaining_qty, unit, expire_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            generateBizNo(prod.category === 'WINE' ? 'WJ' : 'TC').slice(0, 14),
            member.id,
            prod.category,
            prod.name,
            prod.vintage_or_origin || '活动礼赠',
            prod.category === 'WINE' ? '酒窖VIP礼赠区' : '恒温茶仓礼赠区',
            campaign.gift_qty,
            campaign.gift_qty,
            prod.unit,
            futureExp
          );
        } else if (prod.category === 'CIGAR') {
          db.prepare(
            `INSERT INTO cigar_custodies (custody_no, member_id, cigar_name, brand, vitola_spec, humidor_code, slot_no, initial_count, remaining_count, checkin_date, expire_date, care_status)
             VALUES (?, ?, ?, '古巴甄选', ?, '1号西班牙雪松恒温柜', 'VIP-礼赠', ?, ?, date('now','localtime'), ?, 'READY')`
          ).run(
            generateBizNo('CG').slice(0, 14),
            member.id,
            prod.name,
            prod.vintage_or_origin || '活动礼赠',
            campaign.gift_qty,
            campaign.gift_qty,
            futureExp
          );
        }
      }
    }
  }

  return {
    bonusCash,
    bonusPoints,
    giftSummary,
    campaignTitle: campaign.title || '',
  };
}

/**
 * 新贵宾开户自动匹配「新客入会礼 (NEW_MEMBER)」营销活动派发奖励
 */
export function grantNewMemberCampaignReward(memberId: number, operatorName = '系统入会礼') {
  const newMemberCampaign = db
    .prepare(
      `SELECT * FROM campaigns
       WHERE campaign_type = 'NEW_MEMBER' AND is_active = 1
       ORDER BY id DESC LIMIT 1`
    )
    .get() as any;
  if (!newMemberCampaign) return null;
  return dispatchCampaignAssets({
    memberId,
    campaign: newMemberCampaign,
    baseAmount: 0,
    writeWalletForBonusOnly: true,
    operatorName,
    remarkPrefix: '新贵宾入会礼',
  });
}

/**
 * 会员储值充值（自动匹配或指定营销活动：严格校验阈值，赠送礼金、赠送积分、赠送实物礼品入库）
 */
export function rechargeMember(input: {
  memberId: number;
  principalAmount: number;
  bonusAmount?: number;
  bonusPoints?: number;
  campaignId?: number;
  paymentChannel: string;
  operatorName?: string;
  remark?: string;
}) {
  return withTransaction(() => {
    if (input.principalAmount <= 0) throw new Error('充值本金必须大于0');
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(input.memberId) as any;
    if (!member) throw new Error('会员不存在');

    // 查找并校验匹配的储值营销活动（若指定 campaignId 必须满足 threshold_amount <= principalAmount）
    let matchedCampaign: any = null;
    if (input.campaignId) {
      const target = db
        .prepare("SELECT * FROM campaigns WHERE id = ? AND is_active = 1 AND campaign_type = 'RECHARGE_PROMO'")
        .get(Number(input.campaignId)) as any;
      if (target && Number(target.threshold_amount) <= input.principalAmount) {
        matchedCampaign = target;
      }
    }
    if (!matchedCampaign) {
      matchedCampaign = db
        .prepare(
          `SELECT * FROM campaigns
           WHERE campaign_type = 'RECHARGE_PROMO' AND is_active = 1 AND threshold_amount <= ?
           ORDER BY threshold_amount DESC LIMIT 1`
        )
        .get(input.principalAmount);
    }

    const bonus =
      input.bonusAmount !== undefined
        ? Math.max(0, Number(input.bonusAmount))
        : matchedCampaign
        ? Number(matchedCampaign.bonus_cash || 0)
        : 0;
    const rewardPoints =
      input.bonusPoints !== undefined
        ? Math.max(0, Number(input.bonusPoints))
        : matchedCampaign
        ? Number(matchedCampaign.bonus_points || 0)
        : 0;

    const newPrincipal = Number((member.balance_principal + input.principalAmount).toFixed(2));
    const newBonus = Number((member.balance_bonus + bonus).toFixed(2));
    const totalAfter = Number((newPrincipal + newBonus).toFixed(2));
    const newPoints = member.points_balance + rewardPoints;
    const newTotalPts = member.points_total_earned + rewardPoints;

    db.prepare(
      'UPDATE members SET balance_principal = ?, balance_bonus = ?, points_balance = ?, points_total_earned = ? WHERE id = ?'
    ).run(newPrincipal, newBonus, newPoints, newTotalPts, member.id);

    const giftDispatch = dispatchCampaignAssets({
      memberId: member.id,
      campaign: matchedCampaign,
      baseAmount: input.principalAmount,
      writeWalletForBonusOnly: false,
      operatorName: input.operatorName || '系统活动派发',
      remarkPrefix: '储值活动',
    });
    const giftSummaryText = giftDispatch.giftSummary ? `，${giftDispatch.giftSummary}` : '';

    const fullRemark =
      input.remark ||
      `储值本金 ¥${input.principalAmount.toLocaleString()}${bonus > 0 ? `，赠礼金 ¥${bonus.toLocaleString()}` : ''}${
        rewardPoints > 0 ? `，赠积分 ${rewardPoints}` : ''
      }${giftSummaryText}`;

    db.prepare(
      `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
       VALUES (?, 'RECHARGE', ?, ?, ?, ?, ?, ?)`
    ).run(
      member.id,
      input.principalAmount,
      bonus,
      totalAfter,
      input.paymentChannel,
      input.operatorName || '执事收银台',
      fullRemark
    );

    if (rewardPoints > 0) {
      db.prepare(
        `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, remark)
         VALUES (?, ?, 0, 'EARN_RECHARGE', ?, ?, ?, 0, ?)`
      ).run(
        member.id,
        member.id,
        rewardPoints,
        newPoints,
        input.principalAmount,
        `参与活动「${matchedCampaign?.title || '尊享储值'}」获赠礼遇积分`
      );
    }

    const sms = dispatchSmsSecurely(member.phone_obfuscated, 'SMS_RECHARGE_SUCCESS', {
      amount: input.principalAmount,
      bonus,
      balance: totalAfter,
    });

    return {
      memberId: member.id,
      balancePrincipal: newPrincipal,
      balanceBonus: newBonus,
      totalBalance: totalAfter,
      pointsBalance: newPoints,
      rewardPoints,
      giftSummary: giftDispatch.giftSummary,
      campaignTitle: matchedCampaign?.title || '',
      smsNotice: sms,
    };
  });
}

/**
 * 手机收银端扫码识别会员身份（校验动态码有效性但不提前消耗，用于扫码收银或扫码入金）
 */
export function inspectDynamicCode(dynamicToken: string) {
  const parsed = parseAndVerifyDynamicCode(dynamicToken.trim());
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(parsed.memberId) as any;
  if (!member) throw new Error('未找到对应的会员档案');
  return {
    memberId: member.id,
    memberNo: member.member_no,
    name: member.name,
    level: member.level,
    balancePrincipal: member.balance_principal,
    balanceBonus: member.balance_bonus,
    totalBalance: Number((member.balance_principal + member.balance_bonus).toFixed(2)),
    pointsBalance: member.points_balance,
    creditAvailable: Math.max(0, Number((member.credit_limit - member.credit_used).toFixed(2))),
    token: dynamicToken.trim(),
  };
}

/**
 * 1. 会员端生成60秒有效动态会员码
 */
export function issueMemberDynamicCode(memberId: number) {
  const member = db.prepare('SELECT id, member_no, name FROM members WHERE id = ?').get(memberId) as any;
  if (!member) throw new Error('会员不存在');

  // 将该会员之前未使用的旧码置为过期，保证一码一用
  db.prepare(
    "UPDATE payment_verifications SET status = 'EXPIRED' WHERE member_id = ? AND status = 'PENDING'"
  ).run(memberId);

  const code = generateDynamicMemberCode(memberId);
  const info = db
    .prepare(
      `INSERT INTO payment_verifications (token, member_id, expire_at, verify_mode, status)
       VALUES (?, ?, ?, 'MOBILE_POPUP', 'PENDING')`
    )
    .run(code.token, memberId, code.expireAt);

  return {
    verificationId: info.lastInsertRowid,
    token: code.token,
    expireAt: code.expireAt,
    ttlSeconds: code.ttlSeconds,
    memberNo: member.member_no,
    memberName: member.name,
  };
}

/**
 * 2. 管家收银台扫描会员动态码并提交待验证账单
 * - verifyMode = 'MOBILE_POPUP'：生成待会员手机端弹框输入6位支付密码的扣款请求
 * - verifyMode = 'POS_KEYPAD'：会员本人在收银台小键盘直接输入6位密码当场完成校验扣款
 */
export function scanDynamicCodeForOrder(input: {
  dynamicToken: string;
  verifyMode: 'MOBILE_POPUP' | 'POS_KEYPAD';
  payPassword?: string;
  orderPayload: CreateOrderPayload;
}) {
  const parsed = parseAndVerifyDynamicCode(input.dynamicToken);

  const verif = db
    .prepare('SELECT * FROM payment_verifications WHERE token = ?')
    .get(input.dynamicToken) as any;

  if (!verif) {
    throw new Error('动态会员码不存在或已失效');
  }
  if (verif.status !== 'PENDING') {
    throw new Error(`该动态会员码已被使用或失效（当前状态: ${verif.status}），请让会员刷新`);
  }
  if (new Date(verif.expire_at).getTime() < Date.now()) {
    db.prepare("UPDATE payment_verifications SET status = 'EXPIRED' WHERE id = ?").run(verif.id);
    throw new Error('动态会员码已超过60秒有效期，请刷新后重扫');
  }

  // 计算订单预算金额
  const preview = previewOrderCalculation(parsed.memberId, input.orderPayload);

  if (input.verifyMode === 'POS_KEYPAD') {
    if (!input.payPassword) {
      throw new Error('收银键盘二次验证模式下必须提供会员本人输入的6位支付密码');
    }
    // 更新为已扫并立即执行密码验证与结算
    db.prepare(
      "UPDATE payment_verifications SET status = 'SCANNED', verify_mode = 'POS_KEYPAD', order_payload = ?, order_amount = ? WHERE id = ?"
    ).run(JSON.stringify(input.orderPayload), preview.payableAmount, verif.id);

    return confirmPendingVerification({
      verificationId: verif.id,
      memberId: parsed.memberId,
      payPassword: input.payPassword,
    });
  }

  // MOBILE_POPUP 模式：推送给会员端确认
  db.prepare(
    "UPDATE payment_verifications SET status = 'SCANNED', verify_mode = 'MOBILE_POPUP', order_payload = ?, order_amount = ? WHERE id = ?"
  ).run(JSON.stringify(input.orderPayload), preview.payableAmount, verif.id);

  return {
    status: 'AWAITING_MEMBER_PASSWORD',
    verificationId: verif.id,
    memberId: parsed.memberId,
    memberName: preview.member.name,
    orderAmount: preview.totalAmount,
    pointsDeductAmount: preview.pointsDeductAmount,
    payableAmount: preview.payableAmount,
    message: '已扫描动态会员码，正在等待会员手机端弹窗输入6位支付密码确认扣款...',
  };
}

/**
 * 3. 查询会员手机端当前是否有待自己二次密码确认的消费账单（轮询/实时推送触发）
 */
export function getMemberPendingVerifications(memberId: number) {
  const rows = db
    .prepare(
      `SELECT id, token, order_amount, order_payload, status, created_at, expire_at
       FROM payment_verifications
       WHERE member_id = ? AND status = 'SCANNED'
       ORDER BY id DESC LIMIT 5`
    )
    .all(memberId) as any[];

  return rows.map((r) => ({
    ...r,
    order_payload: r.order_payload ? JSON.parse(r.order_payload) : null,
  }));
}

/**
 * 4. 会员本人输入6位独立支付密码确认扣款（手机端弹窗或前台键盘），密码通过后完成原子结账
 */
export function confirmPendingVerification(input: {
  verificationId: number;
  memberId: number;
  payPassword: string;
}) {
  return withTransaction(() => {
    const verif = db
      .prepare('SELECT * FROM payment_verifications WHERE id = ? AND member_id = ?')
      .get(input.verificationId, input.memberId) as any;

    if (!verif) throw new Error('待验证支付单不存在');
    if (verif.status !== 'SCANNED') {
      throw new Error(`支付单状态无效: ${verif.status}`);
    }

    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(input.memberId) as any;
    if (!member) throw new Error('会员不存在');

    if (member.pay_pwd_fail_count >= 5) {
      throw new Error('支付密码连续错误已达5次，账户安全锁定中，请联系店长核实重置');
    }

    const valid = verifyPayPassword(input.payPassword, member.pay_password_hash, member.pay_password_salt);
    if (!valid) {
      const nextFails = member.pay_pwd_fail_count + 1;
      db.prepare('UPDATE members SET pay_pwd_fail_count = ? WHERE id = ?').run(nextFails, member.id);
      throw new Error(`支付密码错误（已输错 ${nextFails}/5 次）`);
    }

    // 校验通过，清零错误次数
    db.prepare('UPDATE members SET pay_pwd_fail_count = 0 WHERE id = ?').run(member.id);

    const payload = JSON.parse(verif.order_payload) as CreateOrderPayload;
    const orderResult = executeOrderSettlement(member.id, payload, verif.id);

    db.prepare(
      "UPDATE payment_verifications SET status = 'CONFIRMED', confirmed_at = datetime('now', 'localtime') WHERE id = ?"
    ).run(verif.id);

    return {
      status: 'PAID',
      verificationId: verif.id,
      ...orderResult,
    };
  });
}

/**
 * 取消待验证支付单
 */
export function cancelPendingVerification(verificationId: number, memberId: number) {
  db.prepare(
    "UPDATE payment_verifications SET status = 'CANCELLED' WHERE id = ? AND member_id = ? AND status = 'SCANNED'"
  ).run(verificationId, memberId);
  return { success: true };
}

/**
 * 订单试算预览（含商品上架校验、积分兑换/抵扣、关联预订已冻结定金抵扣）
 */
export function previewOrderCalculation(memberId: number, payload: CreateOrderPayload) {
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
  if (!member) throw new Error('会员不存在');
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('请至少选择一项消费或兑换品项');
  }

  let totalAmount = 0;
  let totalPointsNeededForExchange = 0;
  const resolvedItems: any[] = [];

  for (const item of payload.items) {
    const qty = Math.floor(Number(item.quantity || 0));
    if (qty <= 0) throw new Error('商品数量必须大于0');
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId) as any;
    if (!product) throw new Error(`商品 ID=${item.productId} 不存在`);
    if (product.status !== 'ACTIVE') throw new Error(`商品「${product.name}」已下架停售`);
    if (product.stock_qty < qty) {
      throw new Error(`商品「${product.name}」库存不足（剩余 ${product.stock_qty}）`);
    }
    const subtotal = Number((product.price * qty).toFixed(2));
    totalAmount += subtotal;
    if (payload.orderType === 'POINTS_EXCHANGE') {
      if (!product.points_price || product.points_price <= 0) {
        throw new Error(`商品「${product.name}」未设置积分兑换分值，不支持积分兑领`);
      }
      totalPointsNeededForExchange += product.points_price * qty;
    }
    resolvedItems.push({ product, ...item, quantity: qty, subtotal });
  }

  let pointsUsed = 0;
  let pointsDeductAmount = 0;

  if (payload.orderType === 'POINTS_EXCHANGE') {
    if (member.points_balance < totalPointsNeededForExchange) {
      throw new Error(`积分不足，需 ${totalPointsNeededForExchange} 积分，当前可用 ${member.points_balance}`);
    }
    pointsUsed = totalPointsNeededForExchange;
    pointsDeductAmount = totalAmount;
  } else if (payload.pointsToUse && payload.pointsToUse > 0) {
    const reqPts = Math.floor(Number(payload.pointsToUse));
    if (member.points_balance < reqPts) {
      throw new Error(`可用积分不足，当前仅余 ${member.points_balance} 积分`);
    }
    const primaryCat = resolvedItems[0]?.product?.category || 'ALL';
    const rule = resolvedItems.every((i) => i.product.category === primaryCat)
      ? getRuleForCategory(primaryCat)
      : getRuleForCategory('ALL');

    if (rule.is_active !== 1 || rule.points_to_rmb_rate <= 0 || rule.max_deduct_percent <= 0) {
      throw new Error('当前积分抵现规则已停用或抵扣比例为 0');
    }

    const maxDeductMoney = Number((totalAmount * rule.max_deduct_percent).toFixed(2));
    const requestedMoney = Number((reqPts * rule.points_to_rmb_rate).toFixed(2));
    pointsDeductAmount = Math.min(requestedMoney, maxDeductMoney, totalAmount);
    pointsUsed = Math.min(reqPts, Math.ceil(pointsDeductAmount / rule.points_to_rmb_rate));
  }

  const afterPointsAmount = Math.max(0, Number((totalAmount - pointsDeductAmount).toFixed(2)));

  // 检查关联预订的已冻结定金：若为本人有效预订且定金处于 FROZEN 状态，则自动抵扣餐费，绝不重复扣款
  let linkedBooking: any = null;
  let depositAppliedAmount = 0;
  let depositRefundAmount = 0;
  if (payload.bookingId) {
    linkedBooking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(payload.bookingId)) as any;
    if (!linkedBooking) throw new Error('关联的预订记录不存在');
    if (linkedBooking.member_id !== member.id) {
      throw new Error('仅限核销当前消费贵宾本人的预订记录');
    }
    if (linkedBooking.status === 'CANCELLED') {
      throw new Error('该预订已取消，不可关联结账');
    }
    if (
      payload.orderType !== 'POINTS_EXCHANGE' &&
      linkedBooking.deposit_status === 'FROZEN' &&
      linkedBooking.deposit_amount > 0
    ) {
      depositAppliedAmount = Math.min(Number(linkedBooking.deposit_amount), afterPointsAmount);
      depositRefundAmount = Math.max(0, Number((Number(linkedBooking.deposit_amount) - depositAppliedAmount).toFixed(2)));
    }
  }

  const payableAmount = Math.max(0, Number((afterPointsAmount - depositAppliedAmount).toFixed(2)));

  return {
    member,
    resolvedItems,
    linkedBooking,
    depositAppliedAmount: Number(depositAppliedAmount.toFixed(2)),
    depositRefundAmount: Number(depositRefundAmount.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
    pointsUsed,
    pointsDeductAmount: Number(pointsDeductAmount.toFixed(2)),
    payableAmount,
  };
}

/**
 * 核心结账与多资产入库事务引擎
 * （支持：直接积分商城兑换、微信/支付宝支付、储值扣款、白名单签单挂账、关联预订定金核销、消费满赠活动、自动生成存酒/存茶/雪茄寄养、触发一级推荐积分）
 */
export function executeOrderSettlement(
  memberId: number,
  payload: CreateOrderPayload,
  verificationId?: number
) {
  const calc = previewOrderCalculation(memberId, payload);
  const {
    member,
    resolvedItems,
    linkedBooking,
    depositAppliedAmount,
    depositRefundAmount,
    totalAmount,
    pointsUsed,
    pointsDeductAmount,
    payableAmount,
  } = calc;

  let balancePaid = 0;
  let cashPaid = 0;
  let creditTabPaid = 0;
  let payStatus: 'PAID' | 'CREDIT_UNPAID' = 'PAID';

  // 1. 扣除积分抵扣/积分兑换
  let currentPoints = member.points_balance;
  if (pointsUsed > 0) {
    currentPoints -= pointsUsed;
    db.prepare('UPDATE members SET points_balance = ? WHERE id = ?').run(currentPoints, member.id);
  }

  // 2. 若关联预订有剩余定金高于账单金额，退回多余本金至储值账户
  let currentPrincipal = Number(member.balance_principal);
  const currentBonus = Number(member.balance_bonus);
  if (depositRefundAmount > 0) {
    currentPrincipal = Number((currentPrincipal + depositRefundAmount).toFixed(2));
    db.prepare('UPDATE members SET balance_principal = ? WHERE id = ?').run(currentPrincipal, member.id);
    db.prepare(
      `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
       VALUES (?, 'DEPOSIT_UNFREEZE', ?, 0, ?, 'BALANCE', ?, ?)`
    ).run(
      member.id,
      depositRefundAmount,
      currentPrincipal + currentBonus,
      payload.operatorName || 'POS收银台',
      `预订 ${linkedBooking.booking_no} 结账定金余款退回本金`
    );
  }

  // 3. 处理应付金额结算（已扣减积分抵扣与预约定金）
  if (payableAmount > 0) {
    if (payload.payChannel === 'BALANCE') {
      const totalAvail = currentPrincipal + currentBonus;
      if (totalAvail < payableAmount) {
        throw new Error(`会员储值余额不足（可用 ¥${totalAvail.toFixed(2)}，应付 ¥${payableAmount.toFixed(2)}）`);
      }
      // 优先扣除本金，再扣赠送金
      const principalDeduction = Math.min(currentPrincipal, payableAmount);
      const bonusDeduction = Number((payableAmount - principalDeduction).toFixed(2));
      const newPrincipal = Number((currentPrincipal - principalDeduction).toFixed(2));
      const newBonus = Number((currentBonus - bonusDeduction).toFixed(2));

      db.prepare('UPDATE members SET balance_principal = ?, balance_bonus = ? WHERE id = ?').run(
        newPrincipal,
        newBonus,
        member.id
      );
      balancePaid = payableAmount;

      db.prepare(
        `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
         VALUES (?, 'CONSUME', ?, ?, ?, 'BALANCE', ?, ?)`
      ).run(
        member.id,
        -principalDeduction,
        -bonusDeduction,
        newPrincipal + newBonus,
        payload.operatorName || 'POS收银台',
        `消费扣款（本金¥${principalDeduction} + 赠金¥${bonusDeduction}${depositAppliedAmount > 0 ? `，已抵预定金¥${depositAppliedAmount}` : ''}）`
      );
    } else if (payload.payChannel === 'CREDIT_TAB') {
      const availCredit = member.credit_limit - member.credit_used;
      if (member.credit_limit <= 0 || availCredit < payableAmount) {
        throw new Error(
          `白名单签单挂账额度不足（授信总额 ¥${member.credit_limit}，剩余可用 ¥${availCredit.toFixed(2)}）`
        );
      }
      db.prepare('UPDATE members SET credit_used = credit_used + ? WHERE id = ?').run(payableAmount, member.id);
      creditTabPaid = payableAmount;
      payStatus = 'CREDIT_UNPAID';
    } else {
      // WECHAT / ALIPAY / CASH 直接现金收款
      cashPaid = payableAmount;
    }
  }

  const orderRemarkParts = [payload.remark || ''];
  if (depositAppliedAmount > 0 && linkedBooking) {
    orderRemarkParts.push(`已核销预订 ${linkedBooking.booking_no} 冻结定金 ¥${depositAppliedAmount}`);
  }
  const finalRemark = orderRemarkParts.filter(Boolean).join('；');

  // 4. 创建订单主记录（保存下单时的一级推荐人快照）
  const orderNo = generateBizNo('ORD');
  const orderInsert = db
    .prepare(
      `INSERT INTO orders (
        order_no, member_id, verification_id, referrer_id_snapshot, booking_id, order_type,
        total_amount, discount_amount, points_used, points_deduct_amount,
        balance_paid_amount, cash_paid_amount, credit_tab_amount, pay_channel, pay_status, operator_name, remark
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      orderNo,
      member.id,
      verificationId || null,
      member.referrer_id || null,
      payload.bookingId || null,
      payload.orderType,
      totalAmount,
      pointsUsed,
      pointsDeductAmount,
      balancePaid,
      cashPaid,
      creditTabPaid,
      payload.payChannel,
      payStatus,
      payload.operatorName || '管家POS',
      finalRemark
    );
  const orderId = Number(orderInsert.lastInsertRowid);

  // 写入积分消耗流水（若有）
  if (pointsUsed > 0) {
    db.prepare(
      `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, related_order_id, remark)
       VALUES (?, ?, 0, ?, ?, ?, ?, 0, ?, ?)`
    ).run(
      member.id,
      member.id,
      payload.orderType === 'POINTS_EXCHANGE' ? 'REDEEM_GOODS' : 'REDEEM_ORDER',
      -pointsUsed,
      currentPoints,
      pointsDeductAmount,
      orderId,
      payload.orderType === 'POINTS_EXCHANGE'
        ? `积分商城兑换 ${orderNo}`
        : `订单 ${orderNo} 积分直接抵扣 ¥${pointsDeductAmount}`
    );
  }

  // 4. 写入订单明细，扣库存，并自动处理「转入存酒/存茶/雪茄寄养」
  const createdCustodies: any[] = [];
  const createdCigars: any[] = [];

  for (const item of resolvedItems) {
    const itemRes = db
      .prepare(
        `INSERT INTO order_items (order_id, member_id, product_id, product_name, category, quantity, unit_price, subtotal_amount, consume_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        orderId,
        member.id,
        item.product.id,
        item.product.name,
        item.product.category,
        item.quantity,
        item.product.price,
        item.subtotal,
        item.consumeMode
      );
    const orderItemId = Number(itemRes.lastInsertRowid);

    const prodBeforeRow = db.prepare('SELECT stock_qty FROM products WHERE id = ?').get(item.product.id) as any;
    const stockBefore = Number(prodBeforeRow?.stock_qty ?? 0);
    const stockAfter = stockBefore - item.quantity;
    db.prepare('UPDATE products SET stock_qty = ? WHERE id = ?').run(stockAfter, item.product.id);
    db.prepare(
      `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
       VALUES (?, ?, ?, 'SALE_OUT', ?, ?, ?, ?, ?, ?)`
    ).run(
      generateBizNo('INV'),
      item.product.id,
      item.product.name,
      -item.quantity,
      stockBefore,
      stockAfter,
      item.product.cost_price || 0,
      payload.orderType === 'POINTS_EXCHANGE'
        ? `积分兑换单 ${orderNo} 核减库存`
        : `消费账单 ${orderNo} 核减库存`,
      payload.operatorName || '管家POS'
    );

    if (item.consumeMode === 'INTO_CUSTODY') {
      const oneYearLater = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      if (item.product.category === 'WINE' || item.product.category === 'TEA') {
        const custodyNo = generateBizNo(item.product.category === 'WINE' ? 'WJ' : 'TC');
        const loc =
          item.cabinetLocation ||
          (item.product.category === 'WINE' ? '酒窖VIP区-待整理' : '恒温茶仓-待整理');
        const cRes = db
          .prepare(
            `INSERT INTO custody_items (custody_no, member_id, order_item_id, item_type, item_name, vintage_spec, cabinet_location, initial_qty, remaining_qty, unit, expire_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            custodyNo,
            member.id,
            orderItemId,
            item.product.category,
            item.product.name,
            item.product.vintage_or_origin,
            loc,
            item.quantity,
            item.quantity,
            item.product.unit,
            oneYearLater
          );
        db.prepare(
          `INSERT INTO custody_logs (custody_id, member_id, action_type, change_qty, remaining_after, booking_id, operator_name, remark)
           VALUES (?, ?, 'DEPOSIT', ?, ?, ?, ?, ?)`
        ).run(
          cRes.lastInsertRowid,
          member.id,
          item.quantity,
          item.quantity,
          payload.bookingId || null,
          payload.operatorName || 'POS收银台',
          `购入转存入库（订单 ${orderNo}）`
        );
        createdCustodies.push({ custodyNo, itemName: item.product.name, qty: item.quantity });
      } else if (item.product.category === 'CIGAR') {
        const custodyNo = generateBizNo('CG');
        // 若商品名称含25支盒装则折算成支数，否则按购买数量计算
        const sticksPerUnit = item.product.unit === '盒' ? 25 : 1;
        const totalSticks = item.quantity * sticksPerUnit;
        const todayStr = new Date().toISOString().slice(0, 10);
        const slotNo = item.slotNo || `VIP-${Math.floor(10 + Math.random() * 89)}`;

        const cigRes = db
          .prepare(
            `INSERT INTO cigar_custodies (custody_no, member_id, order_item_id, cigar_name, brand, vitola_spec, humidor_code, slot_no, initial_count, remaining_count, checkin_date, current_temp, current_humidity, expire_date)
             VALUES (?, ?, ?, ?, ?, ?, '1号西班牙雪松恒温柜', ?, ?, ?, ?, 18.5, 68.0, ?)`
          )
          .run(
            custodyNo,
            member.id,
            orderItemId,
            item.product.name,
            item.product.sub_category,
            item.product.vintage_or_origin,
            slotNo,
            totalSticks,
            totalSticks,
            todayStr,
            oneYearLater
          );
        db.prepare(
          `INSERT INTO cigar_care_logs (cigar_custody_id, member_id, log_type, change_count, remaining_count, temperature, humidity, condition_note, operator_name)
           VALUES (?, ?, 'CHECKIN', ?, ?, 18.5, 68.0, ?, ?)`
        ).run(
          cigRes.lastInsertRowid,
          member.id,
          totalSticks,
          totalSticks,
          `新购雪茄入柜醇化寄养（订单 ${orderNo}）`,
          payload.operatorName || '雪茄侍酒师'
        );
        createdCigars.push({ custodyNo, cigarName: item.product.name, count: totalSticks, slotNo });
      }
    }
  }

  // 若关联包厢预订，标记预订已结账完成且预约定金已抵用
  if (payload.bookingId) {
    db.prepare(
      "UPDATE bookings SET status = 'COMPLETED', deposit_status = CASE WHEN deposit_status='FROZEN' THEN 'APPLIED' ELSE deposit_status END WHERE id = ?"
    ).run(payload.bookingId);
  }

  // 5. 触发严格一级推荐积分结算
  const pointsAwarded = awardPointsForOrder(orderId);

  // 6. 自动匹配「单笔消费满额礼 (CONSUME_GIFT)」营销活动并派发礼金/积分/实物赠礼
  let campaignReward: any = null;
  const actualSpent = Math.max(0, Number((totalAmount - pointsDeductAmount).toFixed(2)));
  if (payload.orderType !== 'POINTS_EXCHANGE' && actualSpent > 0) {
    const consumeCamp = db
      .prepare(
        `SELECT * FROM campaigns
         WHERE campaign_type = 'CONSUME_GIFT' AND is_active = 1 AND threshold_amount <= ?
         ORDER BY threshold_amount DESC LIMIT 1`
      )
      .get(actualSpent) as any;
    if (consumeCamp) {
      campaignReward = dispatchCampaignAssets({
        memberId: member.id,
        campaign: consumeCamp,
        baseAmount: actualSpent,
        writeWalletForBonusOnly: true,
        operatorName: payload.operatorName || '系统满赠派发',
        remarkPrefix: `单笔消费满额礼(${orderNo})`,
      });
    }
  }

  // 7. 发送消费到账提醒短信（底层瞬态解密发送）
  const smsNotice = dispatchSmsSecurely(member.phone_obfuscated, 'SMS_ORDER_PAID', {
    orderNo,
    amount: totalAmount,
  });

  return {
    order: db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId),
    depositAppliedAmount,
    depositRefundAmount,
    pointsAwarded,
    campaignReward,
    createdCustodies,
    createdCigars,
    smsNotice,
  };
}

/**
 * 退单/撤单并自动冲正推荐积分（防财务套利漏洞）
 */
export function refundOrder(orderId: number, operatorName: string, reason = '客户协商退单') {
  return withTransaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    if (!order) throw new Error('订单不存在');
    if (order.pay_status === 'REFUNDED') throw new Error('该订单已退款，不可重复操作');

    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(order.member_id) as any;

    // 1. 退还储值余额
    if (order.balance_paid_amount > 0) {
      const newPrincipal = member.balance_principal + order.balance_paid_amount;
      db.prepare('UPDATE members SET balance_principal = ? WHERE id = ?').run(newPrincipal, member.id);
      db.prepare(
        `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, related_order_id, payment_channel, operator_name, remark)
         VALUES (?, 'REFUND', ?, 0, ?, ?, 'BALANCE', ?, ?)`
      ).run(
        member.id,
        order.balance_paid_amount,
        newPrincipal + member.balance_bonus,
        orderId,
        operatorName,
        `订单 ${order.order_no} 退单退回储值：${reason}`
      );
    }

    // 2. 释放白名单挂账额度
    if (order.credit_tab_amount > 0 && order.pay_status === 'CREDIT_UNPAID') {
      db.prepare('UPDATE members SET credit_used = MAX(0, credit_used - ?) WHERE id = ?').run(
        order.credit_tab_amount,
        member.id
      );
    }

    // 3. 退还下单消耗的抵扣积分
    if (order.points_used > 0) {
      const latestMember = db.prepare('SELECT points_balance FROM members WHERE id = ?').get(member.id) as any;
      const newPts = latestMember.points_balance + order.points_used;
      db.prepare('UPDATE members SET points_balance = ? WHERE id = ?').run(newPts, member.id);
      db.prepare(
        `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, related_order_id, remark)
         VALUES (?, ?, 0, 'EARN_CONSUME', ?, ?, 0, 0, ?, ?)`
      ).run(member.id, member.id, order.points_used, newPts, orderId, `订单 ${order.order_no} 退单返还原抵扣积分`);
    }

    // 4. 逆向冲正该订单产生的自购积分与一级推荐人积分
    revokePointsForOrder(orderId, reason);

    // 5. 回补订单商品库存并写入库存流水
    const orderItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId) as any[];
    for (const oi of orderItems) {
      const prodRow = db.prepare('SELECT id, name, stock_qty, cost_price FROM products WHERE id = ?').get(oi.product_id) as any;
      if (!prodRow) continue;
      const beforeQty = Number(prodRow.stock_qty ?? 0);
      const restoreQty = Number(oi.quantity ?? 0);
      const afterQty = beforeQty + restoreQty;
      db.prepare('UPDATE products SET stock_qty = ? WHERE id = ?').run(afterQty, prodRow.id);
      db.prepare(
        `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
         VALUES (?, ?, ?, 'SALE_OUT', ?, ?, ?, ?, ?, ?)`
      ).run(
        generateBizNo('INV'),
        prodRow.id,
        prodRow.name,
        restoreQty,
        beforeQty,
        afterQty,
        prodRow.cost_price || 0,
        `退单 ${order.order_no} 库存回补：${reason}`,
        operatorName
      );
    }

    // 6. 标记订单状态为 REFUNDED 并记录审计日志
    db.prepare("UPDATE orders SET pay_status = 'REFUNDED' WHERE id = ?").run(orderId);
    db.prepare(
      `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
       VALUES (?, 'MANAGER', 'ORDER_REFUND', ?, ?)`
    ).run(operatorName, member.id, `退单 ${order.order_no}: ${reason}`);

    return { success: true, orderNo: order.order_no, message: '退单成功，对应储值与推荐积分已全部自动冲正' };
  });
}

/**
 * 白名单大佬签单挂账月结清账
 */
export function settleMemberCreditTab(memberId: number, operatorName: string, paymentChannel = 'BANK_TRANSFER') {
  return withTransaction(() => {
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
    if (!member) throw new Error('会员不存在');

    const unpaidOrders = db
      .prepare("SELECT * FROM orders WHERE member_id = ? AND pay_status = 'CREDIT_UNPAID'")
      .all(memberId) as any[];

    if (unpaidOrders.length === 0 || member.credit_used <= 0) {
      throw new Error('该会员当前无未结挂账订单');
    }

    const totalSettle = member.credit_used;
    db.prepare('UPDATE members SET credit_used = 0 WHERE id = ?').run(memberId);
    db.prepare(
      "UPDATE orders SET pay_status = 'PAID', cash_paid_amount = cash_paid_amount + credit_tab_amount WHERE member_id = ? AND pay_status = 'CREDIT_UNPAID'"
    ).run(memberId);

    db.prepare(
      `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
       VALUES (?, 'MANAGER', 'CREDIT_SETTLE', ?, ?)`
    ).run(operatorName, memberId, `月结清账 ¥${totalSettle}（渠道: ${paymentChannel}，共 ${unpaidOrders.length} 笔）`);

    return {
      memberName: member.name,
      settledCount: unpaidOrders.length,
      settledAmount: totalSettle,
    };
  });
}
