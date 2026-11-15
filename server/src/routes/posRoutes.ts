import { Router } from 'express';
import { db, withTransaction } from '../db/database';
import { hashRealPhone, isValidPhone } from '../utils/phoneCipher';
import {
  executeOrderSettlement,
  inspectDynamicCode,
  previewOrderCalculation,
  rechargeMember,
  refundOrder,
  scanDynamicCodeForOrder,
} from '../services/orderService';
import { requireMemberOrStaffPermission, requireStaffPermission } from '../middleware/authMiddleware';

export const posRouter = Router();

// 获取全品项商品与服务目录
posRouter.get('/products', (req, res) => {
  const category = req.query.category ? String(req.query.category) : null;
  const rows = category
    ? db.prepare("SELECT * FROM products WHERE category = ? AND status = 'ACTIVE' ORDER BY id ASC").all(category)
    : db.prepare("SELECT * FROM products WHERE status = 'ACTIVE' ORDER BY category ASC, id ASC").all();
  res.json(rows);
});

// 新增商品（后台管理）
posRouter.post('/products', requireStaffPermission('inventory', 'pos', 'settings'), (req, res) => {
  try {
    const {
      skuCode,
      category,
      subCategory,
      name,
      vintageOrOrigin,
      unit,
      price,
      costPrice,
      minSafetyStock,
      pointsPrice,
      stockQty,
      supportCustody,
      description,
    } = req.body;
    const numPrice = Number(price || 0);
    const info = db
      .prepare(
        `INSERT INTO products (sku_code, category, sub_category, name, vintage_or_origin, unit, price, cost_price, min_safety_stock, points_price, stock_qty, support_custody, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        skuCode || `SKU-${Date.now()}`,
        category,
        subCategory || '',
        name,
        vintageOrOrigin || '',
        unit || '份',
        numPrice,
        costPrice !== undefined ? Number(costPrice) : Math.round(numPrice * 0.55),
        minSafetyStock !== undefined ? Number(minSafetyStock) : 10,
        pointsPrice ? Number(pointsPrice) : null,
        Number(stockQty ?? 0),
        supportCustody ? 1 : 0,
        description || ''
      );
    res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 订单试算（积分抵扣金额预览）
posRouter.post('/preview', requireMemberOrStaffPermission('pos', 'mobile_pos'), (req, res) => {
  try {
    const { memberId, ...payload } = req.body;
    const calc = previewOrderCalculation(Number(memberId), payload);
    res.json({
      totalAmount: calc.totalAmount,
      pointsUsed: calc.pointsUsed,
      pointsDeductAmount: calc.pointsDeductAmount,
      payableAmount: calc.payableAmount,
      memberBalance: calc.member.balance_principal + calc.member.balance_bonus,
      memberPoints: calc.member.points_balance,
      creditAvailable: calc.member.credit_limit - calc.member.credit_used,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 手机收银端：扫码识别会员动态码（或通过手机号/会籍号查询会员办理入金）
posRouter.post('/inspect-code', requireStaffPermission('pos', 'mobile_pos', 'members'), (req, res) => {
  try {
    const { dynamicToken, memberQuery } = req.body;
    const rawToken = String(dynamicToken || '').trim();
    const rawQuery = String(memberQuery || '').trim();

    if (rawToken) {
      return res.json({
        ...inspectDynamicCode(rawToken),
        verifiedByDynamicCode: true,
      });
    }

    if (rawQuery) {
      let member: any;
      if (isValidPhone(rawQuery)) {
        const pHash = hashRealPhone(rawQuery);
        member = db.prepare('SELECT * FROM members WHERE phone_hash = ? OR phone_obfuscated = ?').get(pHash, rawQuery);
      } else {
        member = db
          .prepare('SELECT * FROM members WHERE member_no = ? OR name = ?')
          .get(rawQuery.toUpperCase(), rawQuery);
      }
      if (!member) {
        return res.status(404).json({ error: '未查询到匹配的会员档案' });
      }
      return res.json({
        memberId: member.id,
        memberNo: member.member_no,
        name: member.name,
        level: member.level,
        balancePrincipal: member.balance_principal,
        balanceBonus: member.balance_bonus,
        totalBalance: Number((member.balance_principal + member.balance_bonus).toFixed(2)),
        pointsBalance: member.points_balance,
        creditAvailable: Number((member.credit_limit - member.credit_used).toFixed(2)),
        verifiedByDynamicCode: false,
      });
    }

    return res.status(400).json({ error: '请扫描会员60秒动态码，或输入会员手机号/会籍号' });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 手机收银端：扫会员码或检索会员办理现场储值入金（自动触发营销活动赠金/赠积分/赠礼品）
posRouter.post('/mobile-deposit', requireStaffPermission('pos', 'mobile_pos', 'members'), (req, res) => {
  try {
    const { dynamicToken, memberId, principalAmount, campaignId, paymentChannel, operatorName } = req.body;
    let targetMemberId = memberId ? Number(memberId) : 0;
    if (dynamicToken) {
      const info = inspectDynamicCode(String(dynamicToken));
      targetMemberId = info.memberId;
    }
    if (!targetMemberId) {
      return res.status(400).json({ error: '请先扫描会员码或定位会员身份' });
    }
    const result = rechargeMember({
      memberId: targetMemberId,
      principalAmount: Number(principalAmount),
      campaignId: campaignId ? Number(campaignId) : undefined,
      paymentChannel: paymentChannel || 'WECHAT',
      operatorName: operatorName || req.authUser?.name || '收银执事',
    });
    if (Number(principalAmount) >= 50000 || result.balancePrincipal >= 80000) {
      db.prepare("UPDATE members SET level = 'BLACK' WHERE id = ?").run(targetMemberId);
    }
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 【核心安全流程】收银端扫动态会员码发起待验证账单（MOBILE_POPUP 或 POS_KEYPAD 二次密码验证）
posRouter.post('/scan-and-bill', requireStaffPermission('pos', 'mobile_pos'), (req, res) => {
  try {
    const { dynamicToken, verifyMode, payPassword, orderPayload } = req.body;
    const result = scanDynamicCodeForOrder({
      dynamicToken,
      verifyMode: verifyMode || 'MOBILE_POPUP',
      payPassword,
      orderPayload: {
        ...orderPayload,
        operatorName: orderPayload?.operatorName || req.authUser?.name || '收银执事',
      },
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 查询待验证支付流状态（POS收银台轮询会员是否已在手机端输入密码确认）
posRouter.get('/verifications/:id/status', requireStaffPermission('pos', 'mobile_pos'), (req, res) => {
  const row = db.prepare('SELECT * FROM payment_verifications WHERE id = ?').get(Number(req.params.id)) as any;
  if (!row) return res.status(404).json({ error: '记录不存在' });

  let order = null;
  if (row.status === 'CONFIRMED') {
    order = db.prepare('SELECT * FROM orders WHERE verification_id = ?').get(row.id);
  }
  res.json({ ...row, order });
});

// 会员端积分商城兑换 / 微信支付宝直接下单结算
posRouter.post('/orders', requireMemberOrStaffPermission('pos', 'mobile_pos'), (req, res) => {
  try {
    const { memberId, ...payload } = req.body;
    if (req.authUser?.role === 'MEMBER' && Number(memberId) !== req.authUser.id) {
      return res.status(403).json({ error: '仅限操作本人会籍账户' });
    }
    // 安全兜底：如果是使用会所内储值扣款或白名单挂账，必须走动态码+二次密码验证接口！
    if (payload.payChannel === 'BALANCE' || payload.payChannel === 'CREDIT_TAB') {
      return res.status(403).json({
        error: '会所安全规范：储值余额扣款或挂账消费必须扫会员动态码并完成本人二次密码验证',
      });
    }
    const result = withTransaction(() => executeOrderSettlement(Number(memberId), payload));
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 订单流水与商品明细查询
posRouter.get('/orders', requireStaffPermission('pos', 'mobile_pos', 'dashboard', 'members'), (_req, res) => {
  const orders = db
    .prepare(
      `SELECT o.*, m.name as member_name, m.member_no, m.phone_obfuscated
       FROM orders o
       JOIN members m ON o.member_id = m.id
       ORDER BY o.id DESC LIMIT 60`
    )
    .all() as any[];

  const itemsStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  res.json(
    orders.map((o) => ({
      ...o,
      items: itemsStmt.all(o.id),
    }))
  );
});

// 退单并自动冲正推荐积分
posRouter.post('/orders/:id/refund', requireStaffPermission('pos', 'members', 'settings'), (req, res) => {
  try {
    const { operatorName, reason } = req.body;
    res.json(refundOrder(Number(req.params.id), operatorName || req.authUser?.name || '值班店长', reason));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
