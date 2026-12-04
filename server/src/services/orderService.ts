import { db, withTransaction } from '../db/database';
import {
  generateBizNo,
  generateDynamicMemberCode,
  parseAndVerifyDynamicCode,
  verifyPayPassword,
} from '../utils/security';
import { awardPointsForOrder, getRuleForCategory, revokePointsForOrder } from './referralService';
import { dispatchSmsSecurely } from '../utils/smsGateway';

export const SERVICE_CATEGORIES = new Set(['DINING', 'MAHJONG', 'TEAROOM', 'SERVICE']);

export function isServiceCategory(category?: string): boolean {
  return SERVICE_CATEGORIES.has(String(category || '').toUpperCase());
}

async function resolveIsServiceCategory(category?: string): Promise<boolean> {
  const clean = String(category || '').trim().toUpperCase();
  if (!clean) return false;
  if (SERVICE_CATEGORIES.has(clean)) return true;
  const row = await db.get<{ category_type: string }>(
    'SELECT category_type FROM product_categories WHERE code = ? LIMIT 1',
    [clean]
  );
  return row?.category_type === 'SERVICE';
}

export interface OrderCartItem {
  productId?: number;
  serviceCategory?: 'DINING' | 'TEAROOM' | 'MAHJONG' | 'SERVICE';
  customName?: string;
  customPrice?: number;
  quantity: number;
  consumeMode?: 'IN_STORE' | 'TAKEAWAY' | 'INTO_CUSTODY';
  cabinetLocation?: string;
  slotNo?: string;
}

async function ensureServiceAnchorProduct(rawCat: string) {
  const cat = String(rawCat || 'SERVICE').toUpperCase();
  const safeCat = SERVICE_CATEGORIES.has(cat) ? cat : 'SERVICE';
  const skuCode = `SVC-${safeCat}`;
  let existing = await db.get<any>('SELECT * FROM products WHERE sku_code = ?', [skuCode]);
  if (existing) return existing;

  const labelMap: Record<string, string> = {
    DINING: '定制私房餐饮消费',
    TEAROOM: '茶室雅叙计时/包场消费',
    MAHJONG: '棋牌包厢/加时消费',
    SERVICE: '会所专属席位/服务消费',
  };
  await db.run(
    `INSERT IGNORE INTO products (
      sku_code, category, sub_category, name, vintage_or_origin, unit,
      price, cost_price, min_safety_stock, points_price, stock_qty, support_custody, description, status
    ) VALUES (?, ?, '系统服务锚点', ?, '现场按实结算', '项', 0, 0, 0, NULL, 999999, 0, '用于餐饮/茶室/棋牌室灵活计价结算', 'INACTIVE')`,
    [skuCode, safeCat, labelMap[safeCat] || '专属服务消费']
  );
  existing = await db.get<any>('SELECT * FROM products WHERE sku_code = ?', [skuCode]);
  return existing;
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

function getLocalDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 统一活动奖励派发引擎（赠送礼金、赠送积分、赠送实物礼品出库并自动转私藏窖藏/雪茄柜）
 */
async function dispatchCampaignAssets(params: {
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

  const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
  if (!member) throw new Error('会员不存在');

  const bonusCash = Number(campaign.bonus_cash || 0);
  const bonusPoints = Number(campaign.bonus_points || 0);

  if (writeWalletForBonusOnly && bonusCash > 0) {
    const newBonus = Number((member.balance_bonus + bonusCash).toFixed(2));
    const totalAfter = Number((member.balance_principal + newBonus).toFixed(2));
    await db.run('UPDATE members SET balance_bonus = ? WHERE id = ?', [newBonus, member.id]);
    await db.run(
      `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
       VALUES (?, 'ADJUST', 0, ?, ?, 'SYSTEM', ?, ?)`,
      [member.id, bonusCash, totalAfter, operatorName, `${remarkPrefix}「${campaign.title}」赠送礼金 ¥${bonusCash}`]
    );
  }

  if (writeWalletForBonusOnly && bonusPoints > 0) {
    const latest = await db.get<any>('SELECT points_balance, points_total_earned FROM members WHERE id = ?', [member.id]);
    const nextPts = Number(latest.points_balance) + bonusPoints;
    const nextTotalPts = Number(latest.points_total_earned) + bonusPoints;
    await db.run('UPDATE members SET points_balance = ?, points_total_earned = ? WHERE id = ?', [
      nextPts,
      nextTotalPts,
      member.id,
    ]);
    await db.run(
      `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, remark)
       VALUES (?, ?, 0, 'EARN_RECHARGE', ?, ?, ?, 0, ?)`,
      [
        member.id,
        member.id,
        bonusPoints,
        nextPts,
        baseAmount,
        `${remarkPrefix}「${campaign.title}」获赠礼遇积分`,
      ]
    );
  }

  let giftSummary = '';
  if (campaign.gift_qty > 0 && campaign.gift_name) {
    giftSummary = `赠礼「${campaign.gift_name} × ${campaign.gift_qty}」`;
    if (campaign.gift_product_id) {
      const prod = await db.get<any>('SELECT * FROM products WHERE id = ?', [campaign.gift_product_id]);
      if (prod) {
        const beforeStock = prod.stock_qty;
        const afterStock = Math.max(0, beforeStock - campaign.gift_qty);
        await db.run('UPDATE products SET stock_qty = ? WHERE id = ?', [afterStock, prod.id]);
        await db.run(
          `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
           VALUES (?, ?, ?, 'GIFT_OUT', ?, ?, ?, ?, ?, ?)`,
          [
            generateBizNo('INV'),
            prod.id,
            prod.name,
            -campaign.gift_qty,
            beforeStock,
            afterStock,
            prod.cost_price || 0,
            `${remarkPrefix}「${campaign.title}」赠品出库`,
            operatorName,
          ]
        );

        const futureExp = getLocalDateStr(new Date(Date.now() + 365 * 86400000));
        const todayDate = getLocalDateStr();
        if (prod.category === 'TEA' || prod.category === 'WINE') {
          await db.run(
            `INSERT INTO custody_items (custody_no, member_id, item_type, item_name, vintage_spec, cabinet_location, initial_qty, remaining_qty, unit, expire_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              generateBizNo(prod.category === 'WINE' ? 'WJ' : 'TC').slice(0, 14),
              member.id,
              prod.category,
              prod.name,
              prod.vintage_or_origin || '活动礼赠',
              prod.category === 'WINE' ? '酒窖VIP礼赠区' : '恒温茶仓礼赠区',
              campaign.gift_qty,
              campaign.gift_qty,
              prod.unit,
              futureExp,
            ]
          );
        } else if (prod.category === 'CIGAR') {
          await db.run(
            `INSERT INTO cigar_custodies (custody_no, member_id, cigar_name, brand, vitola_spec, humidor_code, slot_no, initial_count, remaining_count, checkin_date, expire_date, care_status)
             VALUES (?, ?, ?, '古巴甄选', ?, '1号西班牙雪松恒温柜', 'VIP-礼赠', ?, ?, ?, ?, 'READY')`,
            [
              generateBizNo('CG').slice(0, 14),
              member.id,
              prod.name,
              prod.vintage_or_origin || '活动礼赠',
              campaign.gift_qty,
              campaign.gift_qty,
              todayDate,
              futureExp,
            ]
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
export async function grantNewMemberCampaignReward(memberId: number, operatorName = '系统入会礼') {
  const newMemberCampaign = await db.get<any>(
    `SELECT * FROM campaigns
     WHERE campaign_type = 'NEW_MEMBER' AND is_active = 1
     ORDER BY id DESC LIMIT 1`
  );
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
export async function rechargeMember(input: {
  memberId: number;
  principalAmount: number;
  bonusAmount?: number;
  bonusPoints?: number;
  campaignId?: number;
  paymentChannel: string;
  operatorName?: string;
  remark?: string;
}) {
  return withTransaction(async () => {
    if (input.principalAmount <= 0) throw new Error('充值本金必须大于0');
    const member = await db.get<any>('SELECT * FROM members WHERE id = ? FOR UPDATE', [input.memberId]);
    if (!member) throw new Error('会员不存在');

    let matchedCampaign: any = null;
    if (input.campaignId) {
      const target = await db.get<any>(
        "SELECT * FROM campaigns WHERE id = ? AND is_active = 1 AND campaign_type = 'RECHARGE_PROMO'",
        [Number(input.campaignId)]
      );
      if (target && Number(target.threshold_amount) <= input.principalAmount) {
        matchedCampaign = target;
      }
    }
    if (!matchedCampaign) {
      matchedCampaign = await db.get<any>(
        `SELECT * FROM campaigns
         WHERE campaign_type = 'RECHARGE_PROMO' AND is_active = 1 AND threshold_amount <= ?
         ORDER BY threshold_amount DESC LIMIT 1`,
        [input.principalAmount]
      );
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

    await db.run(
      'UPDATE members SET balance_principal = ?, balance_bonus = ?, points_balance = ?, points_total_earned = ? WHERE id = ?',
      [newPrincipal, newBonus, newPoints, newTotalPts, member.id]
    );

    const giftDispatch = await dispatchCampaignAssets({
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

    await db.run(
      `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
       VALUES (?, 'RECHARGE', ?, ?, ?, ?, ?, ?)`,
      [
        member.id,
        input.principalAmount,
        bonus,
        totalAfter,
        input.paymentChannel,
        input.operatorName || '执事收银台',
        fullRemark,
      ]
    );

    if (rewardPoints > 0) {
      await db.run(
        `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, remark)
         VALUES (?, ?, 0, 'EARN_RECHARGE', ?, ?, ?, 0, ?)`,
        [
          member.id,
          member.id,
          rewardPoints,
          newPoints,
          input.principalAmount,
          `参与活动「${matchedCampaign?.title || '尊享储值'}」获赠礼遇积分`,
        ]
      );
    }

    const sms = await dispatchSmsSecurely(member.phone_obfuscated, 'SMS_RECHARGE_SUCCESS', {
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
 * 手机收银端扫码识别会员身份
 */
export async function inspectDynamicCode(dynamicToken: string) {
  const parsed = parseAndVerifyDynamicCode(dynamicToken.trim());
  const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [parsed.memberId]);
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
export async function issueMemberDynamicCode(memberId: number) {
  const member = await db.get<any>('SELECT id, member_no, name FROM members WHERE id = ?', [memberId]);
  if (!member) throw new Error('会员不存在');

  await db.run(
    "UPDATE payment_verifications SET status = 'EXPIRED' WHERE member_id = ? AND status = 'PENDING'",
    [memberId]
  );

  const code = generateDynamicMemberCode(memberId);
  const info = await db.run(
    `INSERT INTO payment_verifications (token, member_id, expire_at, verify_mode, status)
     VALUES (?, ?, ?, 'MOBILE_POPUP', 'PENDING')`,
    [code.token, memberId, code.expireAt]
  );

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
 */
export async function scanDynamicCodeForOrder(input: {
  dynamicToken: string;
  verifyMode: 'MOBILE_POPUP' | 'POS_KEYPAD';
  payPassword?: string;
  orderPayload: CreateOrderPayload;
}) {
  const parsed = parseAndVerifyDynamicCode(input.dynamicToken);

  return withTransaction(async () => {
    const verif = await db.get<any>('SELECT * FROM payment_verifications WHERE token = ? FOR UPDATE', [
      input.dynamicToken,
    ]);

    if (!verif) {
      throw new Error('动态会员码不存在或已失效');
    }
    if (verif.status !== 'PENDING') {
      throw new Error(`该动态会员码已被使用或失效（当前状态: ${verif.status}），请让会员刷新`);
    }
    if (new Date(verif.expire_at).getTime() < Date.now()) {
      await db.run("UPDATE payment_verifications SET status = 'EXPIRED' WHERE id = ? AND status = 'PENDING'", [
        verif.id,
      ]);
      throw new Error('动态会员码已超过60秒有效期，请刷新后重扫');
    }

    const preview = await previewOrderCalculation(parsed.memberId, input.orderPayload);

    if (input.verifyMode === 'POS_KEYPAD') {
      if (!input.payPassword) {
        throw new Error('收银键盘二次验证模式下必须提供会员本人输入的6位支付密码');
      }
      const claimRes = await db.run(
        "UPDATE payment_verifications SET status = 'SCANNED', verify_mode = 'POS_KEYPAD', order_payload = ?, order_amount = ? WHERE id = ? AND status = 'PENDING'",
        [JSON.stringify(input.orderPayload), preview.payableAmount, verif.id]
      );
      if (claimRes.changes !== 1) {
        throw new Error('该动态会员码已被并发扫描使用，请刷新后重试');
      }

      return confirmPendingVerification({
        verificationId: verif.id,
        memberId: parsed.memberId,
        payPassword: input.payPassword,
      });
    }

    const claimRes = await db.run(
      "UPDATE payment_verifications SET status = 'SCANNED', verify_mode = 'MOBILE_POPUP', order_payload = ?, order_amount = ? WHERE id = ? AND status = 'PENDING'",
      [JSON.stringify(input.orderPayload), preview.payableAmount, verif.id]
    );
    if (claimRes.changes !== 1) {
      throw new Error('该动态会员码已被并发扫描使用，请刷新后重试');
    }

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
  });
}

/**
 * 3. 查询会员手机端当前是否有待自己二次密码确认的消费账单
 */
export async function getMemberPendingVerifications(memberId: number) {
  const rows = await db.all<any>(
    `SELECT id, token, order_amount, order_payload, status, created_at, expire_at
     FROM payment_verifications
     WHERE member_id = ? AND status = 'SCANNED'
     ORDER BY id DESC LIMIT 5`,
    [memberId]
  );

  return rows.map((r) => ({
    ...r,
    order_payload: r.order_payload ? JSON.parse(r.order_payload) : null,
  }));
}

/**
 * 4. 会员本人输入6位独立支付密码确认扣款
 */
export async function confirmPendingVerification(input: {
  verificationId: number;
  memberId: number;
  payPassword: string;
}) {
  return withTransaction(async () => {
    const verif = await db.get<any>(
      'SELECT * FROM payment_verifications WHERE id = ? AND member_id = ? FOR UPDATE',
      [input.verificationId, input.memberId]
    );

    if (!verif) throw new Error('待验证支付单不存在');
    if (verif.status !== 'SCANNED') {
      throw new Error(`支付单状态无效: ${verif.status}`);
    }

    const member = await db.get<any>('SELECT * FROM members WHERE id = ? FOR UPDATE', [input.memberId]);
    if (!member) throw new Error('会员不存在');

    if (member.pay_pwd_fail_count >= 5) {
      throw new Error('支付密码连续错误已达5次，账户安全锁定中，请联系店长核实重置');
    }

    const valid = verifyPayPassword(input.payPassword, member.pay_password_hash, member.pay_password_salt);
    if (!valid) {
      const nextFails = member.pay_pwd_fail_count + 1;
      await db.run('UPDATE members SET pay_pwd_fail_count = ? WHERE id = ?', [nextFails, member.id]);
      throw new Error(`支付密码错误（已输错 ${nextFails}/5 次）`);
    }

    await db.run('UPDATE members SET pay_pwd_fail_count = 0 WHERE id = ?', [member.id]);

    const lockRes = await db.run(
      "UPDATE payment_verifications SET status = 'CONFIRMED', confirmed_at = NOW() WHERE id = ? AND status = 'SCANNED'",
      [verif.id]
    );
    if (lockRes.changes !== 1) {
      throw new Error('该支付单正在处理或已完成确认，请勿重复提交');
    }

    const payload = JSON.parse(verif.order_payload) as CreateOrderPayload;
    const orderResult = await executeOrderSettlement(member.id, payload, verif.id);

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
export async function cancelPendingVerification(verificationId: number, memberId: number) {
  await db.run(
    "UPDATE payment_verifications SET status = 'CANCELLED' WHERE id = ? AND member_id = ? AND status = 'SCANNED'",
    [verificationId, memberId]
  );
  return { success: true };
}

/**
 * 订单试算预览
 */
export async function previewOrderCalculation(
  memberId: number,
  payload: CreateOrderPayload,
  options: { lockForUpdate?: boolean } = {}
) {
  const lockSql = options.lockForUpdate ? ' FOR UPDATE' : '';
  const member = await db.get<any>(`SELECT * FROM members WHERE id = ?${lockSql}`, [memberId]);
  if (!member) throw new Error('会员不存在');
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('请至少选择一项消费或兑换品项');
  }

  // 若启用悲观锁，先按 productId 升序锁定全部商品行，杜绝并发死锁与库存超卖
  const lockedProductsMap = new Map<number, any>();
  if (options.lockForUpdate) {
    const uniqueProductIds = Array.from(
      new Set(payload.items.map((i) => Number(i.productId || 0)).filter((pid) => pid > 0))
    ).sort((a, b) => a - b);
    for (const pid of uniqueProductIds) {
      const pRow = await db.get<any>('SELECT * FROM products WHERE id = ? FOR UPDATE', [pid]);
      if (pRow) lockedProductsMap.set(pid, pRow);
    }
  }

  let totalAmount = 0;
  let totalPointsNeededForExchange = 0;
  const resolvedItems: any[] = [];

  for (const item of payload.items) {
    const qty = Math.floor(Number(item.quantity || 0));
    if (qty <= 0) throw new Error('商品数量必须大于0');

    let product: any = null;
    if (item.productId && Number(item.productId) > 0) {
      product = options.lockForUpdate
        ? lockedProductsMap.get(Number(item.productId))
        : await db.get<any>('SELECT * FROM products WHERE id = ?', [item.productId]);
      if (!product) throw new Error(`商品 ID=${item.productId} 不存在`);
      if (product.status !== 'ACTIVE' && !String(product.sku_code || '').startsWith('SVC-')) {
        throw new Error(`商品「${product.name}」已下架停售`);
      }
    } else if (item.serviceCategory && isServiceCategory(item.serviceCategory)) {
      product = await ensureServiceAnchorProduct(item.serviceCategory);
      if (!product) throw new Error('无法初始化特殊服务结算档案');
    } else {
      throw new Error('请选择有效商品或指定餐饮/茶室/棋牌服务类别');
    }

    const effectiveCategory = String(
      item.serviceCategory && isServiceCategory(item.serviceCategory) ? item.serviceCategory : product.category
    ).toUpperCase();
    const isSvc = await resolveIsServiceCategory(effectiveCategory);
    const displayName = String(item.customName || '').trim() || product.name;
    const unitPrice =
      isSvc && item.customPrice !== undefined && item.customPrice !== null
        ? Number(item.customPrice)
        : Number(product.price || 0);

    if (!Number.isFinite(unitPrice) || unitPrice < 0 || (!item.productId && unitPrice <= 0)) {
      throw new Error(`消费品项「${displayName}」金额无效，请输入大于 0 的结算金额`);
    }
    if (!isSvc && product.stock_qty < qty) {
      throw new Error(`商品「${displayName}」库存不足（剩余 ${product.stock_qty}）`);
    }
    const consumeMode = item.consumeMode || 'IN_STORE';
    if (consumeMode === 'INTO_CUSTODY' && product.support_custody !== 1) {
      throw new Error(`商品「${displayName}」不支持入窖寄养，请选择到店品鉴或礼盒自提`);
    }
    const subtotal = Number((unitPrice * qty).toFixed(2));
    totalAmount += subtotal;
    if (payload.orderType === 'POINTS_EXCHANGE') {
      if (!product.points_price || product.points_price <= 0) {
        throw new Error(`商品「${displayName}」未设置积分兑换分值，不支持积分兑领`);
      }
      totalPointsNeededForExchange += product.points_price * qty;
    }
    resolvedItems.push({
      product,
      displayName,
      effectiveCategory,
      unitPrice,
      isServiceItem: isSvc,
      ...item,
      consumeMode,
      quantity: qty,
      subtotal,
    });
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
      ? await getRuleForCategory(primaryCat)
      : await getRuleForCategory('ALL');

    if (rule.is_active !== 1 || rule.points_to_rmb_rate <= 0 || rule.max_deduct_percent <= 0) {
      throw new Error('当前积分抵现规则已停用或抵扣比例为 0');
    }

    const maxDeductMoney = Number((totalAmount * rule.max_deduct_percent).toFixed(2));
    const requestedMoney = Number((reqPts * rule.points_to_rmb_rate).toFixed(2));
    pointsDeductAmount = Math.min(requestedMoney, maxDeductMoney, totalAmount);
    pointsUsed = Math.min(reqPts, Math.ceil(pointsDeductAmount / rule.points_to_rmb_rate));
  }

  const afterPointsAmount = Math.max(0, Number((totalAmount - pointsDeductAmount).toFixed(2)));

  let linkedBooking: any = null;
  let depositAppliedAmount = 0;
  let depositRefundAmount = 0;
  if (payload.bookingId) {
    linkedBooking = await db.get<any>(`SELECT * FROM bookings WHERE id = ?${lockSql}`, [Number(payload.bookingId)]);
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
 */
export async function executeOrderSettlement(
  memberId: number,
  payload: CreateOrderPayload,
  verificationId?: number
) {
  return withTransaction(async () => {
  const calc = await previewOrderCalculation(memberId, payload, { lockForUpdate: true });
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
    await db.run('UPDATE members SET points_balance = ? WHERE id = ?', [currentPoints, member.id]);
  }

  // 2. 若关联预订有剩余定金高于账单金额，退回多余本金至储值账户
  let currentPrincipal = Number(member.balance_principal);
  const currentBonus = Number(member.balance_bonus);
  if (depositRefundAmount > 0) {
    currentPrincipal = Number((currentPrincipal + depositRefundAmount).toFixed(2));
    await db.run('UPDATE members SET balance_principal = ? WHERE id = ?', [currentPrincipal, member.id]);
    await db.run(
      `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
       VALUES (?, 'DEPOSIT_UNFREEZE', ?, 0, ?, 'BALANCE', ?, ?)`,
      [
        member.id,
        depositRefundAmount,
        currentPrincipal + currentBonus,
        payload.operatorName || 'POS收银台',
        `预订 ${linkedBooking.booking_no} 结账定金余款退回本金`,
      ]
    );
  }

  // 3. 处理应付金额结算
  if (payableAmount > 0) {
    if (payload.payChannel === 'BALANCE') {
      const totalAvail = currentPrincipal + currentBonus;
      if (totalAvail < payableAmount) {
        throw new Error(`会员储值余额不足（可用 ¥${totalAvail.toFixed(2)}，应付 ¥${payableAmount.toFixed(2)}）`);
      }
      const principalDeduction = Math.min(currentPrincipal, payableAmount);
      const bonusDeduction = Number((payableAmount - principalDeduction).toFixed(2));
      const newPrincipal = Number((currentPrincipal - principalDeduction).toFixed(2));
      const newBonus = Number((currentBonus - bonusDeduction).toFixed(2));

      await db.run('UPDATE members SET balance_principal = ?, balance_bonus = ? WHERE id = ?', [
        newPrincipal,
        newBonus,
        member.id,
      ]);
      balancePaid = payableAmount;

      await db.run(
        `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
         VALUES (?, 'CONSUME', ?, ?, ?, 'BALANCE', ?, ?)`,
        [
          member.id,
          -principalDeduction,
          -bonusDeduction,
          newPrincipal + newBonus,
          payload.operatorName || 'POS收银台',
          `消费扣款（本金¥${principalDeduction} + 赠金¥${bonusDeduction}${depositAppliedAmount > 0 ? `，已抵预定金¥${depositAppliedAmount}` : ''}）`,
        ]
      );
    } else if (payload.payChannel === 'CREDIT_TAB') {
      const availCredit = member.credit_limit - member.credit_used;
      if (member.credit_limit <= 0 || availCredit < payableAmount) {
        throw new Error(
          `白名单签单挂账额度不足（授信总额 ¥${member.credit_limit}，剩余可用 ¥${availCredit.toFixed(2)}）`
        );
      }
      await db.run('UPDATE members SET credit_used = credit_used + ? WHERE id = ?', [payableAmount, member.id]);
      creditTabPaid = payableAmount;
      payStatus = 'CREDIT_UNPAID';
    } else {
      cashPaid = payableAmount;
    }
  }

  const orderRemarkParts = [payload.remark || ''];
  if (depositAppliedAmount > 0 && linkedBooking) {
    orderRemarkParts.push(`已核销预订 ${linkedBooking.booking_no} 冻结定金 ¥${depositAppliedAmount}`);
  }
  const finalRemark = orderRemarkParts.filter(Boolean).join('；');

  // 4. 创建订单主记录
  const orderNo = generateBizNo('ORD');
  const orderInsert = await db.run(
    `INSERT INTO orders (
      order_no, member_id, verification_id, referrer_id_snapshot, booking_id, order_type,
      total_amount, discount_amount, points_used, points_deduct_amount,
      balance_paid_amount, cash_paid_amount, credit_tab_amount, pay_channel, pay_status, operator_name, remark
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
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
      finalRemark,
    ]
  );
  const orderId = Number(orderInsert.lastInsertRowid);

  if (pointsUsed > 0) {
    await db.run(
      `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, related_order_id, remark)
       VALUES (?, ?, 0, ?, ?, ?, ?, 0, ?, ?)`,
      [
        member.id,
        member.id,
        payload.orderType === 'POINTS_EXCHANGE' ? 'REDEEM_GOODS' : 'REDEEM_ORDER',
        -pointsUsed,
        currentPoints,
        pointsDeductAmount,
        orderId,
        payload.orderType === 'POINTS_EXCHANGE'
          ? `积分商城兑换 ${orderNo}`
          : `订单 ${orderNo} 积分直接抵扣 ¥${pointsDeductAmount}`,
      ]
    );
  }

  const createdCustodies: any[] = [];
  const createdCigars: any[] = [];

  for (const item of resolvedItems) {
    const itemRes = await db.run(
      `INSERT INTO order_items (order_id, member_id, product_id, product_name, category, quantity, unit_price, subtotal_amount, consume_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        member.id,
        item.product.id,
        item.displayName,
        item.effectiveCategory,
        item.quantity,
        item.unitPrice,
        item.subtotal,
        item.consumeMode,
      ]
    );
    const orderItemId = Number(itemRes.lastInsertRowid);

    if (!item.isServiceItem) {
      const prodBeforeRow = await db.get<any>('SELECT stock_qty FROM products WHERE id = ? FOR UPDATE', [item.product.id]);
      const stockBefore = Number(prodBeforeRow?.stock_qty ?? 0);
      if (stockBefore < item.quantity) {
        throw new Error(`商品「${item.displayName}」库存不足（剩余 ${stockBefore}）`);
      }
      const stockAfter = stockBefore - item.quantity;
      await db.run('UPDATE products SET stock_qty = ? WHERE id = ?', [stockAfter, item.product.id]);
      await db.run(
        `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
         VALUES (?, ?, ?, 'SALE_OUT', ?, ?, ?, ?, ?, ?)`,
        [
          generateBizNo('INV'),
          item.product.id,
          item.displayName,
          -item.quantity,
          stockBefore,
          stockAfter,
          item.product.cost_price || 0,
          payload.orderType === 'POINTS_EXCHANGE'
            ? `积分兑换单 ${orderNo} 核减库存`
            : `消费账单 ${orderNo} 核减库存`,
          payload.operatorName || '管家POS',
        ]
      );
    }

    if (item.consumeMode === 'INTO_CUSTODY') {
      const oneYearLater = getLocalDateStr(new Date(Date.now() + 365 * 86400000));
      if (item.product.category === 'WINE' || item.product.category === 'TEA') {
        const custodyNo = generateBizNo(item.product.category === 'WINE' ? 'WJ' : 'TC');
        const loc =
          item.cabinetLocation ||
          (item.product.category === 'WINE' ? '酒窖VIP区-待整理' : '恒温茶仓-待整理');
        const cRes = await db.run(
          `INSERT INTO custody_items (custody_no, member_id, order_item_id, item_type, item_name, vintage_spec, cabinet_location, initial_qty, remaining_qty, unit, expire_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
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
            oneYearLater,
          ]
        );
        await db.run(
          `INSERT INTO custody_logs (custody_id, member_id, action_type, change_qty, remaining_after, booking_id, operator_name, remark)
           VALUES (?, ?, 'DEPOSIT', ?, ?, ?, ?, ?)`,
          [
            cRes.lastInsertRowid,
            member.id,
            item.quantity,
            item.quantity,
            payload.bookingId || null,
            payload.operatorName || 'POS收银台',
            `购入转存入库（订单 ${orderNo}）`,
          ]
        );
        createdCustodies.push({ custodyNo, itemName: item.product.name, qty: item.quantity });
      } else if (item.product.category === 'CIGAR') {
        const custodyNo = generateBizNo('CG');
        const sticksPerUnit = item.product.unit === '盒' ? 25 : 1;
        const totalSticks = item.quantity * sticksPerUnit;
        const todayStr = getLocalDateStr();
        const slotNo = item.slotNo || `VIP-${Math.floor(10 + Math.random() * 89)}`;

        const cigRes = await db.run(
          `INSERT INTO cigar_custodies (custody_no, member_id, order_item_id, cigar_name, brand, vitola_spec, humidor_code, slot_no, initial_count, remaining_count, checkin_date, current_temp, current_humidity, expire_date)
           VALUES (?, ?, ?, ?, ?, ?, '1号西班牙雪松恒温柜', ?, ?, ?, ?, 18.5, 68.0, ?)`,
          [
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
            oneYearLater,
          ]
        );
        await db.run(
          `INSERT INTO cigar_care_logs (cigar_custody_id, member_id, log_type, change_count, remaining_count, temperature, humidity, condition_note, operator_name)
           VALUES (?, ?, 'CHECKIN', ?, ?, 18.5, 68.0, ?, ?)`,
          [
            cigRes.lastInsertRowid,
            member.id,
            totalSticks,
            totalSticks,
            `新购雪茄入柜醇化寄养（订单 ${orderNo}）`,
            payload.operatorName || '雪茄侍酒师',
          ]
        );
        createdCigars.push({ custodyNo, cigarName: item.product.name, count: totalSticks, slotNo });
      }
    }
  }

  if (payload.bookingId) {
    await db.run(
      "UPDATE bookings SET status = 'COMPLETED', deposit_status = CASE WHEN deposit_status='FROZEN' THEN 'APPLIED' ELSE deposit_status END WHERE id = ?",
      [payload.bookingId]
    );
  }

  // 5. 触发严格一级推荐积分结算
  const pointsAwarded = await awardPointsForOrder(orderId);

  // 6. 自动匹配「单笔消费满额礼 (CONSUME_GIFT)」营销活动
  let campaignReward: any = null;
  const actualSpent = Math.max(0, Number((totalAmount - pointsDeductAmount).toFixed(2)));
  if (payload.orderType !== 'POINTS_EXCHANGE' && actualSpent > 0) {
    const consumeCamp = await db.get<any>(
      `SELECT * FROM campaigns
       WHERE campaign_type = 'CONSUME_GIFT' AND is_active = 1 AND threshold_amount <= ?
       ORDER BY threshold_amount DESC LIMIT 1`,
      [actualSpent]
    );
    if (consumeCamp) {
      campaignReward = await dispatchCampaignAssets({
        memberId: member.id,
        campaign: consumeCamp,
        baseAmount: actualSpent,
        writeWalletForBonusOnly: true,
        operatorName: payload.operatorName || '系统满赠派发',
        remarkPrefix: `单笔消费满额礼(${orderNo})`,
      });
    }
  }

  // 7. 发送消费到账提醒短信
  const smsNotice = await dispatchSmsSecurely(member.phone_obfuscated, 'SMS_ORDER_PAID', {
    orderNo,
    amount: totalAmount,
  });

  return {
    order: await db.get('SELECT * FROM orders WHERE id = ?', [orderId]),
    depositAppliedAmount,
    depositRefundAmount,
    pointsAwarded,
    campaignReward,
    createdCustodies,
    createdCigars,
    smsNotice,
  };
  });
}

/**
 * 退单/撤单并自动冲正推荐积分（防财务套利漏洞）
 */
export async function refundOrder(orderId: number, operatorName: string, reason = '客户协商退单') {
  return withTransaction(async () => {
    const order = await db.get<any>('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!order) throw new Error('订单不存在');
    if (order.pay_status === 'REFUNDED') throw new Error('该订单已退款，不可重复操作');

    const lockOrderRes = await db.run(
      "UPDATE orders SET pay_status = 'REFUNDED' WHERE id = ? AND pay_status != 'REFUNDED'",
      [orderId]
    );
    if (lockOrderRes.changes !== 1) {
      throw new Error('该订单正在退款或已退款，请勿重复提交');
    }

    const member = await db.get<any>('SELECT * FROM members WHERE id = ? FOR UPDATE', [order.member_id]);

    // 1. 退还储值余额
    if (order.balance_paid_amount > 0) {
      const newPrincipal = member.balance_principal + order.balance_paid_amount;
      await db.run('UPDATE members SET balance_principal = ? WHERE id = ?', [newPrincipal, member.id]);
      await db.run(
        `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, related_order_id, payment_channel, operator_name, remark)
         VALUES (?, 'REFUND', ?, 0, ?, ?, 'BALANCE', ?, ?)`,
        [
          member.id,
          order.balance_paid_amount,
          newPrincipal + member.balance_bonus,
          orderId,
          operatorName,
          `订单 ${order.order_no} 退单退回储值：${reason}`,
        ]
      );
    }

    // 2. 释放白名单挂账额度
    if (order.credit_tab_amount > 0 && order.pay_status === 'CREDIT_UNPAID') {
      await db.run('UPDATE members SET credit_used = GREATEST(0, credit_used - ?) WHERE id = ?', [
        order.credit_tab_amount,
        member.id,
      ]);
    }

    // 3. 退还下单消耗的抵扣积分
    if (order.points_used > 0) {
      const latestMember = await db.get<any>('SELECT points_balance FROM members WHERE id = ?', [member.id]);
      const newPts = latestMember.points_balance + order.points_used;
      await db.run('UPDATE members SET points_balance = ? WHERE id = ?', [newPts, member.id]);
      await db.run(
        `INSERT INTO points_logs (member_id, source_member_id, referral_level, type, points_change, points_after, base_amount, ratio_applied, related_order_id, remark)
         VALUES (?, ?, 0, 'EARN_CONSUME', ?, ?, 0, 0, ?, ?)`,
        [member.id, member.id, order.points_used, newPts, orderId, `订单 ${order.order_no} 退单返还原抵扣积分`]
      );
    }

    // 4. 逆向冲正该订单产生的自购积分与一级推荐人积分
    await revokePointsForOrder(orderId, reason);

    // 5. 回补订单商品库存并写入库存流水（餐饮/茶室/棋牌等服务项不扣减实物库藏）
    const orderItems = await db.all<any>('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
    for (const oi of orderItems) {
      if (await resolveIsServiceCategory(oi.category)) continue;
      const prodRow = await db.get<any>('SELECT id, name, stock_qty, cost_price FROM products WHERE id = ? FOR UPDATE', [
        oi.product_id,
      ]);
      if (!prodRow) continue;
      const beforeQty = Number(prodRow.stock_qty ?? 0);
      const restoreQty = Number(oi.quantity ?? 0);
      const afterQty = beforeQty + restoreQty;
      await db.run('UPDATE products SET stock_qty = ? WHERE id = ?', [afterQty, prodRow.id]);
      await db.run(
        `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
         VALUES (?, ?, ?, 'SALE_OUT', ?, ?, ?, ?, ?, ?)`,
        [
          generateBizNo('INV'),
          prodRow.id,
          prodRow.name,
          restoreQty,
          beforeQty,
          afterQty,
          prodRow.cost_price || 0,
          `退单 ${order.order_no} 库存回补：${reason}`,
          operatorName,
        ]
      );
    }

    // 6. 记录审计日志（pay_status 已在事务起始原子锁定为 REFUNDED）
    await db.run(
      `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
       VALUES (?, 'MANAGER', 'ORDER_REFUND', ?, ?)`,
      [operatorName, member.id, `退单 ${order.order_no}: ${reason}`]
    );

    return { success: true, orderNo: order.order_no, message: '退单成功，对应储值与推荐积分已全部自动冲正' };
  });
}

/**
 * 白名单大佬签单挂账月结清账
 */
export async function settleMemberCreditTab(memberId: number, operatorName: string, paymentChannel = 'BANK_TRANSFER') {
  return withTransaction(async () => {
    const member = await db.get<any>('SELECT * FROM members WHERE id = ? FOR UPDATE', [memberId]);
    if (!member) throw new Error('会员不存在');

    const unpaidOrders = await db.all<any>(
      "SELECT * FROM orders WHERE member_id = ? AND pay_status = 'CREDIT_UNPAID' FOR UPDATE",
      [memberId]
    );

    if (unpaidOrders.length === 0 || member.credit_used <= 0) {
      throw new Error('该会员当前无未结挂账订单');
    }

    const totalSettle = member.credit_used;
    await db.run('UPDATE members SET credit_used = 0 WHERE id = ?', [memberId]);
    await db.run(
      "UPDATE orders SET pay_status = 'PAID', cash_paid_amount = cash_paid_amount + credit_tab_amount WHERE member_id = ? AND pay_status = 'CREDIT_UNPAID'",
      [memberId]
    );

    await db.run(
      `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
       VALUES (?, 'MANAGER', 'CREDIT_SETTLE', ?, ?)`,
      [operatorName, memberId, `月结清账 ¥${totalSettle}（渠道: ${paymentChannel}，共 ${unpaidOrders.length} 笔）`]
    );

    return {
      memberName: member.name,
      settledCount: unpaidOrders.length,
      settledAmount: totalSettle,
    };
  });
}

/**
 * 会员端自购前独立校验 6 位安全支付密码（独立落库错误次数锁定，防止外层事务回滚吞掉失败计数）
 */
export async function verifyMemberPayPasswordStrict(memberId: number, payPassword: string) {
  const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
  if (!member) throw new Error('会员不存在');
  if (member.pay_pwd_fail_count >= 5) {
    throw new Error('支付密码连续错误已达5次锁定中，请联系店长重置');
  }
  if (!verifyPayPassword(String(payPassword || ''), member.pay_password_hash, member.pay_password_salt)) {
    const nextFails = Number(member.pay_pwd_fail_count || 0) + 1;
    await db.run('UPDATE members SET pay_pwd_fail_count = ? WHERE id = ?', [nextFails, member.id]);
    throw new Error(`6位安全支付密码验证失败（已输错 ${nextFails}/5 次）`);
  }
  if (member.pay_pwd_fail_count > 0) {
    await db.run('UPDATE members SET pay_pwd_fail_count = 0 WHERE id = ?', [member.id]);
  }
  return member;
}

/**
 * 会员端提交微信/支付宝线上购藏申请单（防未付先扣库存与入窖）
 */
export async function createOnlineOrderRequest(input: {
  memberId: number;
  items: OrderCartItem[];
  pointsToUse?: number;
  payChannel: 'WECHAT' | 'ALIPAY';
  remark?: string;
}) {
  const channel = String(input.payChannel || 'WECHAT').toUpperCase();
  if (channel !== 'WECHAT' && channel !== 'ALIPAY') {
    throw new Error('线上购藏待确认单仅支持微信 (WECHAT) 或支付宝 (ALIPAY) 通道');
  }

  for (const item of input.items || []) {
    if (item.consumeMode === 'INTO_CUSTODY') {
      const prod = await db.get<any>('SELECT name, support_custody FROM products WHERE id = ?', [item.productId]);
      if (prod && prod.support_custody !== 1) {
        throw new Error(`商品「${prod.name}」不支持入窖寄养，请选择到店品鉴或礼盒自提`);
      }
    }
  }

  const calc = await previewOrderCalculation(input.memberId, {
    orderType: 'PRODUCT_BUY',
    items: input.items,
    pointsToUse: input.pointsToUse,
    payChannel: channel,
    remark: input.remark,
  });

  if (calc.payableAmount <= 0) {
    throw new Error('实付金额为 0，请直接使用储值或积分方式结算');
  }

  const onlineOrderNo = generateBizNo('ONL');
  const itemSummary = calc.resolvedItems
    .map(
      (i: any) =>
        `${i.product.name}×${i.quantity}(${
          i.consumeMode === 'INTO_CUSTODY' ? '入窖寄存' : i.consumeMode === 'TAKEAWAY' ? '礼盒自提' : '到店品鉴'
        })`
    )
    .join('、');

  const ins = await db.run(
    `INSERT INTO online_orders (
      online_order_no, member_id, items_json, total_amount, points_used,
      points_deduct_amount, payable_amount, pay_channel, status, remark
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      onlineOrderNo,
      input.memberId,
      JSON.stringify(input.items),
      calc.totalAmount,
      calc.pointsUsed,
      calc.pointsDeductAmount,
      calc.payableAmount,
      channel,
      String(input.remark || '').trim() || `会员线上选购 ${itemSummary}`,
    ]
  );

  const onlineOrderId = Number(ins.lastInsertRowid);
  await db.run(
    `INSERT INTO system_notifications (target_role, category, title, content, related_id)
     VALUES ('STAFF', 'ONLINE_ORDER', ?, ?, ?)`,
    [
      `待核销线上购藏单 · ${calc.member.name} ¥${calc.payableAmount.toLocaleString()}`,
      `单号 ${onlineOrderNo}（${calc.member.member_no}）通过 ${channel === 'WECHAT' ? '微信支付' : '支付宝'} 线上选购「${itemSummary}」，实付 ¥${calc.payableAmount.toLocaleString()}，请核对收款后确认入库/出货。`,
      onlineOrderId,
    ]
  );

  const row = await db.get<any>('SELECT * FROM online_orders WHERE id = ?', [onlineOrderId]);
  return {
    ...row,
    items: JSON.parse(row.items_json || '[]'),
    itemSummary,
    message: '已生成线上购藏支付单，待会所收银核对收款（或商户回调确认）后即时出货/转入私藏',
  };
}

/**
 * 财务/执事确认线上购藏收款并完成订单结算与私藏入库
 */
export async function confirmOnlineOrder(onlineOrderId: number, operatorName = '财务收银') {
  return withTransaction(async () => {
    const row = await db.get<any>('SELECT * FROM online_orders WHERE id = ? FOR UPDATE', [onlineOrderId]);
    if (!row) throw new Error('线上购藏单不存在');
    if (row.status !== 'PENDING') {
      throw new Error(`该线上购藏单当前状态为 ${row.status}，无法重复确认`);
    }

    const lockRes = await db.run(
      "UPDATE online_orders SET status = 'CONFIRMED', operator_name = ?, confirmed_at = NOW() WHERE id = ? AND status = 'PENDING'",
      [operatorName, onlineOrderId]
    );
    if (lockRes.changes !== 1) {
      throw new Error('该线上购藏单已被并发核销');
    }

    const items = JSON.parse(row.items_json || '[]') as OrderCartItem[];
    const settlement = await executeOrderSettlement(row.member_id, {
      orderType: 'PRODUCT_BUY',
      items,
      pointsToUse: Number(row.points_used || 0),
      payChannel: (row.pay_channel || 'WECHAT') as any,
      operatorName,
      remark: `核销线上购藏单 ${row.online_order_no}${row.remark ? `；${row.remark}` : ''}`,
    });

    await db.run('UPDATE online_orders SET settled_order_id = ?, settled_order_no = ? WHERE id = ?', [
      settlement.order.id,
      settlement.order.order_no,
      onlineOrderId,
    ]);

    const hasCustody =
      (settlement.createdCustodies?.length || 0) > 0 || (settlement.createdCigars?.length || 0) > 0;
    await db.run(
      `INSERT INTO system_notifications (target_role, target_member_id, category, title, content, related_id)
       VALUES ('MEMBER', ?, 'ONLINE_ORDER_CONFIRMED', ?, ?, ?)`,
      [
        row.member_id,
        `线上购藏已确认 · ¥${Number(row.payable_amount).toLocaleString()}`,
        `您的线上购藏单 ${row.online_order_no} 已核验入账（正式单号 ${settlement.order.order_no}）${
          hasCustody ? '，藏品已转入您的「私藏」窖仓/恒温柜' : '，执事已备妥礼品/雅席服务'
        }。`,
        onlineOrderId,
      ]
    );

    return {
      onlineOrderNo: row.online_order_no,
      ...settlement,
    };
  });
}

/**
 * 驳回未收款的线上购藏单
 */
export async function rejectOnlineOrder(onlineOrderId: number, operatorName = '财务收银', reason = '未收到对应收款') {
  const upd = await db.run(
    "UPDATE online_orders SET status = 'REJECTED', operator_name = ?, remark = ? WHERE id = ? AND status = 'PENDING'",
    [operatorName, reason, onlineOrderId]
  );
  if (upd.changes !== 1) {
    throw new Error('线上购藏单不存在或已处理');
  }
  return { success: true };
}

/**
 * 会员自行取消待核销的线上购藏单
 */
export async function cancelOnlineOrder(onlineOrderId: number, memberId: number) {
  const upd = await db.run(
    "UPDATE online_orders SET status = 'CANCELLED' WHERE id = ? AND member_id = ? AND status = 'PENDING'",
    [onlineOrderId, memberId]
  );
  if (upd.changes !== 1) {
    throw new Error('仅支持取消尚未确认的待支付购藏单');
  }
  return { success: true };
}
