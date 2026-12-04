import { Router } from 'express';
import { db, withTransaction } from '../db/database';
import { hashRealPhone, isValidPhone } from '../utils/phoneCipher';
import {
  cancelOnlineOrder,
  createOnlineOrderRequest,
  executeOrderSettlement,
  inspectDynamicCode,
  previewOrderCalculation,
  rechargeMember,
  refundOrder,
  scanDynamicCodeForOrder,
  verifyMemberPayPasswordStrict,
} from '../services/orderService';
import {
  cancelScanPayOrder,
  confirmManualScanPayOrder,
  createScanPayOrder,
  getScanPayOrderStatus,
} from '../services/paymentGatewayService';
import { getRuleForCategory } from '../services/referralService';
import { generateBizNo } from '../utils/security';
import {
  asyncRoute,
  parseRequestAuth,
  requireMemberOrStaffPermission,
  requireStaffPermission,
} from '../middleware/authMiddleware';

export const posRouter = Router();

// 获取商品与服务品类列表
posRouter.get(
  '/categories',
  asyncRoute(async (req, res) => {
    const includeInactive = req.query.includeInactive === '1';
    const auth = includeInactive ? await parseRequestAuth(req) : null;
    const allowInactive = includeInactive && auth && (auth.role === 'STAFF' || auth.role === 'SUPER_ADMIN');
    const whereSql = allowInactive ? '' : 'WHERE c.is_active = 1';
    const rows = await db.all<any>(
      `SELECT c.*, COALESCE(p.cnt, 0) AS product_count
       FROM product_categories c
       LEFT JOIN (SELECT category, COUNT(*) AS cnt FROM products GROUP BY category) p
         ON p.category = c.code
       ${whereSql}
       ORDER BY c.sort_order ASC, c.id ASC`
    );
    res.json(rows);
  })
);

// 新增商品品类
posRouter.post(
  '/categories',
  requireStaffPermission('inventory', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const { code, name, shortName, categoryType, showInHome, sortOrder, description } = req.body || {};
      const cleanCode = String(code || '')
        .trim()
        .toUpperCase();
      const cleanName = String(name || '').trim();
      if (!/^[A-Z0-9_]{2,32}$/.test(cleanCode)) {
        return res.status(400).json({ error: '品类编码须为 2-32 位大写字母、数字或下划线（如 TEAWARE）' });
      }
      if (!cleanName) {
        return res.status(400).json({ error: '品类名称必填' });
      }
      const existing = await db.get('SELECT id FROM product_categories WHERE code = ?', [cleanCode]);
      if (existing) {
        return res.status(400).json({ error: `品类编码 ${cleanCode} 已存在` });
      }
      const resolvedType = categoryType === 'SERVICE' ? 'SERVICE' : 'PHYSICAL';
      const cleanShort = String(shortName || cleanName.slice(0, 4)).trim();
      const info = await db.run(
        `INSERT INTO product_categories (code, name, short_name, category_type, show_in_home, sort_order, is_system, is_active, description)
         VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?)`,
        [
          cleanCode,
          cleanName,
          cleanShort,
          resolvedType,
          showInHome !== undefined ? (showInHome ? 1 : 0) : resolvedType === 'PHYSICAL' ? 1 : 0,
          Number(sortOrder ?? 100),
          String(description || '').trim(),
        ]
      );
      const created = await db.get(
        `SELECT c.*, 0 AS product_count FROM product_categories c WHERE c.id = ?`,
        [Number(info.lastInsertRowid)]
      );
      res.json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 编辑商品品类
posRouter.put(
  '/categories/:id',
  requireStaffPermission('inventory', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const catId = Number(req.params.id);
      const existing = await db.get<any>('SELECT * FROM product_categories WHERE id = ?', [catId]);
      if (!existing) return res.status(404).json({ error: '品类不存在' });

      const { name, shortName, categoryType, showInHome, sortOrder, isActive, description } = req.body || {};
      const cleanName = String(name ?? existing.name).trim();
      if (!cleanName) return res.status(400).json({ error: '品类名称不能为空' });

      const nextType =
        existing.is_system === 1
          ? existing.category_type
          : categoryType === 'SERVICE' || categoryType === 'PHYSICAL'
          ? categoryType
          : existing.category_type;

      await db.run(
        `UPDATE product_categories
         SET name = ?, short_name = ?, category_type = ?, show_in_home = ?, sort_order = ?, is_active = ?, description = ?
         WHERE id = ?`,
        [
          cleanName,
          String(shortName ?? existing.short_name).trim() || cleanName.slice(0, 4),
          nextType,
          showInHome !== undefined ? (showInHome ? 1 : 0) : existing.show_in_home,
          sortOrder !== undefined ? Number(sortOrder) : existing.sort_order,
          isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active,
          description !== undefined ? String(description).trim() : existing.description,
          catId,
        ]
      );
      const updated = await db.get(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category = c.code) AS product_count
         FROM product_categories c WHERE c.id = ?`,
        [catId]
      );
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 删除自定义商品品类
posRouter.delete(
  '/categories/:id',
  requireStaffPermission('inventory', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const catId = Number(req.params.id);
      const existing = await db.get<any>('SELECT * FROM product_categories WHERE id = ?', [catId]);
      if (!existing) return res.status(404).json({ error: '品类不存在' });
      if (existing.is_system === 1) {
        return res.status(400).json({ error: '系统内置基础品类不可删除，您可修改其显示名称或设为停用' });
      }
      const cntRow = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM products WHERE category = ?', [
        existing.code,
      ]);
      if ((cntRow?.cnt || 0) > 0) {
        return res.status(400).json({
          error: `该品类下尚有 ${cntRow?.cnt} 项商品，请先转移或清理商品后再删除，或将其设为停用`,
        });
      }
      await db.run('DELETE FROM product_categories WHERE id = ?', [catId]);
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 获取当前生效的积分抵扣/兑换比例规则
posRouter.get(
  '/points-rule',
  asyncRoute(async (req, res) => {
    const category = String(req.query.category || 'ALL');
    const rule = await getRuleForCategory(category);
    res.json(rule);
  })
);

// 获取全品项商品与服务目录
posRouter.get(
  '/products',
  asyncRoute(async (req, res) => {
    const category = req.query.category ? String(req.query.category) : null;
    const includeInactive = req.query.includeInactive === '1';
    const auth = includeInactive ? await parseRequestAuth(req) : null;
    const allowInactive = includeInactive && auth && (auth.role === 'STAFF' || auth.role === 'SUPER_ADMIN');

    const statusCond = allowInactive ? '1=1' : "status = 'ACTIVE'";
    const rows = category
      ? await db.all(`SELECT * FROM products WHERE category = ? AND ${statusCond} ORDER BY id ASC`, [category])
      : await db.all(`SELECT * FROM products WHERE ${statusCond} ORDER BY category ASC, id ASC`);
    res.json(rows);
  })
);

// 新增商品（后台管理，含初始库存建档流水）
posRouter.post(
  '/products',
  requireStaffPermission('inventory', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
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
      const cleanName = String(name || '').trim();
      const cleanCategory = String(category || '').trim().toUpperCase();
      if (!cleanName || !cleanCategory) {
        return res.status(400).json({ error: '商品品类与商品名称必填' });
      }
      const catRow = await db.get<any>('SELECT * FROM product_categories WHERE code = ?', [cleanCategory]);
      if (!catRow) {
        return res.status(400).json({ error: `未找到品类 ${cleanCategory}，请先在「商品品类管理」中创建` });
      }
      const isServiceCat =
        catRow.category_type === 'SERVICE' ||
        ['DINING', 'MAHJONG', 'TEAROOM', 'SERVICE'].includes(cleanCategory);
      const numPrice = Number(price || 0);
      const numCost = costPrice !== undefined ? Number(costPrice) : Math.round(numPrice * 0.55);
      const initQty = Math.max(0, Number(stockQty ?? 0));

      const created = await withTransaction(async () => {
        const info = await db.run(
          `INSERT INTO products (sku_code, category, sub_category, name, vintage_or_origin, unit, price, cost_price, min_safety_stock, points_price, stock_qty, support_custody, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            skuCode || `SKU-${Date.now()}`,
            cleanCategory,
            subCategory || '',
            cleanName,
            vintageOrOrigin || '',
            unit || '份',
            numPrice,
            numCost,
            minSafetyStock !== undefined ? Number(minSafetyStock) : 10,
            pointsPrice && Number(pointsPrice) > 0 ? Number(pointsPrice) : null,
            initQty,
            supportCustody ? 1 : 0,
            description || '',
          ]
        );

        const productId = Number(info.lastInsertRowid);
        if (initQty > 0 && !isServiceCat) {
          await db.run(
            `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
             VALUES (?, ?, ?, 'PURCHASE_IN', ?, 0, ?, ?, '新品建档初始入库', ?)`,
            [
              generateBizNo('INV'),
              productId,
              cleanName,
              initQty,
              initQty,
              numCost,
              req.authUser?.name || '采购库管',
            ]
          );
        }

        return db.get('SELECT * FROM products WHERE id = ?', [productId]);
      });

      res.json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 编辑/上下架商品
posRouter.put(
  '/products/:id',
  requireStaffPermission('inventory', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const productId = Number(req.params.id);
      const existing = await db.get<any>('SELECT * FROM products WHERE id = ?', [productId]);
      if (!existing) return res.status(404).json({ error: '商品不存在' });

      const {
        category,
        subCategory,
        name,
        vintageOrOrigin,
        unit,
        price,
        costPrice,
        minSafetyStock,
        pointsPrice,
        supportCustody,
        description,
        status,
      } = req.body;

      const cleanName = String(name ?? existing.name).trim();
      if (!cleanName) return res.status(400).json({ error: '商品名称不能为空' });

      const cleanCat = category !== undefined ? String(category).trim().toUpperCase() : existing.category;
      if (category !== undefined) {
        const catRow = await db.get('SELECT id FROM product_categories WHERE code = ?', [cleanCat]);
        if (!catRow) return res.status(400).json({ error: `未找到品类 ${cleanCat}` });
      }

      const nextStatus = status === 'INACTIVE' || status === 'ACTIVE' ? status : existing.status;

      await db.run(
        `UPDATE products
         SET category = ?, sub_category = ?, name = ?, vintage_or_origin = ?, unit = ?,
             price = ?, cost_price = ?, min_safety_stock = ?, points_price = ?,
             support_custody = ?, description = ?, status = ?
         WHERE id = ?`,
        [
          cleanCat,
          subCategory ?? existing.sub_category,
          cleanName,
          vintageOrOrigin ?? existing.vintage_or_origin,
          unit ?? existing.unit,
          price !== undefined ? Number(price) : existing.price,
          costPrice !== undefined ? Number(costPrice) : existing.cost_price,
          minSafetyStock !== undefined ? Number(minSafetyStock) : existing.min_safety_stock,
          pointsPrice !== undefined
            ? pointsPrice && Number(pointsPrice) > 0
              ? Number(pointsPrice)
              : null
            : existing.points_price,
          supportCustody !== undefined ? (supportCustody ? 1 : 0) : existing.support_custody,
          description ?? existing.description,
          nextStatus,
          productId,
        ]
      );

      res.json(await db.get('SELECT * FROM products WHERE id = ?', [productId]));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 订单试算
posRouter.post(
  '/preview',
  requireMemberOrStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const { memberId, ...payload } = req.body;
      const targetMemberId = req.authUser?.role === 'MEMBER' ? req.authUser.id : Number(memberId);
      const calc = await previewOrderCalculation(targetMemberId, payload);
      res.json({
        totalAmount: calc.totalAmount,
        pointsUsed: calc.pointsUsed,
        pointsDeductAmount: calc.pointsDeductAmount,
        depositAppliedAmount: calc.depositAppliedAmount,
        depositRefundAmount: calc.depositRefundAmount,
        payableAmount: calc.payableAmount,
        memberBalance: calc.member.balance_principal + calc.member.balance_bonus,
        memberPoints: calc.member.points_balance,
        creditAvailable: calc.member.credit_limit - calc.member.credit_used,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 手机收银端：扫码识别会员动态码或检索会员
posRouter.post(
  '/inspect-code',
  requireStaffPermission('pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    try {
      const { dynamicToken, memberQuery } = req.body;
      const rawToken = String(dynamicToken || '').trim();
      const rawQuery = String(memberQuery || '').trim();

      if (rawToken) {
        const inspected = await inspectDynamicCode(rawToken);
        const confirmedBookings = await db.all(
          `SELECT b.id, b.booking_no, b.booking_date, b.time_slot, b.service_type, b.deposit_amount, b.deposit_status,
                  v.name as venue_name, v.package_price, v.has_dining_table, v.has_mahjong_table
           FROM bookings b JOIN venues v ON b.venue_id = v.id
           WHERE b.member_id = ? AND b.status = 'CONFIRMED'
           ORDER BY b.booking_date ASC, b.id ASC`,
          [inspected.memberId]
        );
        return res.json({
          ...inspected,
          confirmedBookings,
          verifiedByDynamicCode: true,
        });
      }

      if (rawQuery) {
        let member: any;
        if (isValidPhone(rawQuery)) {
          const pHash = hashRealPhone(rawQuery);
          member = await db.get('SELECT * FROM members WHERE phone_hash = ? OR phone_obfuscated = ?', [
            pHash,
            rawQuery,
          ]);
        } else {
          member = await db.get('SELECT * FROM members WHERE member_no = ? OR name = ?', [
            rawQuery.toUpperCase(),
            rawQuery,
          ]);
        }
        if (!member) {
          return res.status(404).json({ error: '未查询到匹配的会员档案' });
        }
        const confirmedBookings = await db.all(
          `SELECT b.id, b.booking_no, b.booking_date, b.time_slot, b.service_type, b.deposit_amount, b.deposit_status,
                  v.name as venue_name, v.package_price, v.has_dining_table, v.has_mahjong_table
           FROM bookings b JOIN venues v ON b.venue_id = v.id
           WHERE b.member_id = ? AND b.status = 'CONFIRMED'
           ORDER BY b.booking_date ASC, b.id ASC`,
          [member.id]
        );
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
          confirmedBookings,
          verifiedByDynamicCode: false,
        });
      }

      return res.status(400).json({ error: '请扫描会员60秒动态码，或输入会员手机号/会籍号' });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 手机收银端：扫会员码或检索会员办理现场储值入金
posRouter.post(
  '/mobile-deposit',
  requireStaffPermission('pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    try {
      const { dynamicToken, memberId, principalAmount, campaignId, paymentChannel, operatorName } = req.body;
      let targetMemberId = memberId ? Number(memberId) : 0;
      if (dynamicToken) {
        const info = await inspectDynamicCode(String(dynamicToken));
        targetMemberId = info.memberId;
      }
      if (!targetMemberId) {
        return res.status(400).json({ error: '请先扫描会员码或定位会员身份' });
      }
      const result = await rechargeMember({
        memberId: targetMemberId,
        principalAmount: Number(principalAmount),
        campaignId: campaignId ? Number(campaignId) : undefined,
        paymentChannel: paymentChannel || 'WECHAT',
        operatorName: operatorName || req.authUser?.name || '收银执事',
      });
      if (Number(principalAmount) >= 50000 || result.balancePrincipal >= 80000) {
        await db.run("UPDATE members SET level = 'BLACK' WHERE id = ?", [targetMemberId]);
      }
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 扫动态会员码发起待验证账单
posRouter.post(
  '/scan-and-bill',
  requireStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const { dynamicToken, verifyMode, payPassword, orderPayload } = req.body;
      const result = await scanDynamicCodeForOrder({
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
  })
);

// 查询待验证支付流状态
posRouter.get(
  '/verifications/:id/status',
  requireStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    const row = await db.get<any>('SELECT * FROM payment_verifications WHERE id = ?', [Number(req.params.id)]);
    if (!row) return res.status(404).json({ error: '记录不存在' });

    let order = null;
    if (row.status === 'CONFIRMED') {
      order = await db.get('SELECT * FROM orders WHERE verification_id = ?', [row.id]);
    }
    res.json({ ...row, order });
  })
);

// 会员端在线购藏（储值支付/积分兑领）/ 前台收银直接下单结算
posRouter.post(
  '/orders',
  requireMemberOrStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const { memberId, payPassword, ...payload } = req.body;
      const isMemberSelf = req.authUser?.role === 'MEMBER';
      const targetMemberId = isMemberSelf ? req.authUser!.id : Number(memberId);

      if (isMemberSelf) {
        if (memberId && Number(memberId) !== req.authUser!.id) {
          return res.status(403).json({ error: '仅限操作本人会籍账户' });
        }
        const isPointsExchange = payload.orderType === 'POINTS_EXCHANGE' && payload.payChannel === 'POINTS';
        const isBalancePurchase = payload.orderType === 'PRODUCT_BUY' && payload.payChannel === 'BALANCE';
        if (!isPointsExchange && !isBalancePurchase) {
          return res.status(403).json({
            error: '会员端自助直结仅支持储值余额支付或积分兑领；微信/支付宝购藏请走线上支付单通道',
          });
        }
        try {
          await verifyMemberPayPasswordStrict(targetMemberId, String(payPassword || ''));
        } catch (pwdErr: any) {
          const msg = String(pwdErr.message || '');
          const code = msg.includes('锁定') ? 403 : 401;
          return res.status(code).json({ error: msg });
        }
      } else if (payload.payChannel === 'BALANCE' || payload.payChannel === 'CREDIT_TAB') {
        return res.status(403).json({
          error: '会所安全规范：储值余额扣款或挂账消费必须扫会员动态码并完成本人二次密码验证',
        });
      }

      const result = await withTransaction(() =>
        executeOrderSettlement(targetMemberId, {
          ...payload,
          operatorName: isMemberSelf ? '会员线上自购' : payload.operatorName || req.authUser?.name || '管家POS',
        })
      );

      if (isMemberSelf && payload.orderType === 'PRODUCT_BUY') {
        const orderRow = result.order as any;
        await db.run(
          `INSERT INTO system_notifications (target_role, category, title, content, related_id)
           VALUES ('STAFF', 'ONLINE_ORDER_PAID', ?, ?, ?)`,
          [
            `会员线上购藏已成单 · ¥${Number(orderRow.total_amount || 0).toLocaleString()}`,
            `单号 ${orderRow.order_no} 已通过会籍储值余额支付结算，请执事留意私窖入库或礼盒/到店备货安排。`,
            Number(orderRow.id),
          ]
        );
      }

      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 会员端发起微信/支付宝线上购藏待确认单
posRouter.post(
  '/online-orders',
  requireMemberOrStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const { memberId, items, pointsToUse, payChannel, remark } = req.body;
      const isMemberSelf = req.authUser?.role === 'MEMBER';
      const targetMemberId = isMemberSelf ? req.authUser!.id : Number(memberId);
      if (isMemberSelf && memberId && Number(memberId) !== req.authUser!.id) {
        return res.status(403).json({ error: '仅限操作本人会籍账户' });
      }
      const created = await createOnlineOrderRequest({
        memberId: targetMemberId,
        items,
        pointsToUse: pointsToUse ? Number(pointsToUse) : 0,
        payChannel,
        remark,
      });
      res.json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 会员端取消尚未支付确认的线上购藏单
posRouter.post(
  '/online-orders/:id/cancel',
  requireMemberOrStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const memberId = req.authUser?.role === 'MEMBER' ? req.authUser.id : Number(req.body?.memberId);
      res.json(await cancelOnlineOrder(orderId, memberId));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 订单流水与商品明细查询
posRouter.get(
  '/orders',
  requireStaffPermission('pos', 'mobile_pos', 'dashboard', 'members'),
  asyncRoute(async (_req, res) => {
    const orders = await db.all<any>(
      `SELECT o.*, m.name as member_name, m.member_no, m.phone_obfuscated
       FROM orders o
       JOIN members m ON o.member_id = m.id
       ORDER BY o.id DESC LIMIT 60`
    );

    const results = [];
    for (const o of orders) {
      const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [o.id]);
      results.push({ ...o, items });
    }
    res.json(results);
  })
);

// 退单并自动冲正推荐积分
posRouter.post(
  '/orders/:id/refund',
  requireStaffPermission('pos', 'members', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const { operatorName, reason } = req.body;
      res.json(await refundOrder(Number(req.params.id), operatorName || req.authUser?.name || '值班店长', reason));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 微信 / 支付宝扫码收款预下单（支持主扫收款码与被扫付款码）
posRouter.post(
  '/pay-orders',
  requireStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const { memberId, payChannel, payMode, authCode, orderPayload } = req.body;
      const result = await createScanPayOrder({
        memberId: Number(memberId),
        payChannel,
        payMode,
        authCode,
        orderPayload,
        operatorName: req.authUser?.name || '收银执事',
      });
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 查询扫码支付单实时状态（实盘模式下同步主动向微信/支付宝查单）
posRouter.get(
  '/pay-orders/:payOrderNo/status',
  requireStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      res.json(await getScanPayOrderStatus(String(req.params.payOrderNo || '').trim()));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 门店静态码 / 模拟模式下收银员确认客人已付款并核销入账
posRouter.post(
  '/pay-orders/:payOrderNo/confirm',
  requireStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      res.json(
        await confirmManualScanPayOrder(
          String(req.params.payOrderNo || '').trim(),
          req.authUser?.name || '收银执事'
        )
      );
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 取消待支付扫码单
posRouter.post(
  '/pay-orders/:payOrderNo/cancel',
  requireStaffPermission('pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      res.json(await cancelScanPayOrder(String(req.params.payOrderNo || '').trim()));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);
