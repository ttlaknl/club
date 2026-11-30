import { db, withTransaction } from '../db/database';
import { generateBizNo } from '../utils/security';
import { getExpiringCustodyAlerts } from './custodyService';

function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 会所运营驾驶舱看板数据
 */
export async function getDashboardSummary() {
  const now = new Date();
  const todayStr = formatLocalDate(now);
  const tomorrowStr = formatLocalDate(new Date(now.getTime() + 86400000));

  const memberStats = await db.get<any>(
    `SELECT COUNT(*) as totalMembers,
            COALESCE(SUM(balance_principal + balance_bonus), 0) as totalStoredValue,
            COALESCE(SUM(points_balance), 0) as totalPointsPool,
            COALESCE(SUM(credit_used), 0) as totalCreditUnpaid
     FROM members`
  );

  const revenueStats = await db.get<any>(
    `SELECT COUNT(*) as totalOrders,
            COALESCE(SUM(total_amount), 0) as grossSales,
            COALESCE(SUM(balance_paid_amount), 0) as balancePaid,
            COALESCE(SUM(cash_paid_amount), 0) as cashPaid,
            COALESCE(SUM(credit_tab_amount), 0) as creditPaid
     FROM orders
     WHERE pay_status != 'REFUNDED'`
  );

  const upcomingBookings = await db.all<any>(
    `SELECT b.*, m.name as member_name, m.phone_obfuscated, v.name as venue_name
     FROM bookings b
     JOIN members m ON b.member_id = m.id
     JOIN venues v ON b.venue_id = v.id
     WHERE b.booking_date >= ? AND b.status != 'CANCELLED'
     ORDER BY b.booking_date ASC, b.time_slot ASC
     LIMIT 10`,
    [todayStr]
  );

  // 饮食禁忌与提前备酒备雪茄提醒（近2天餐饮宴席）
  const diningDietaryWarnings = upcomingBookings
    .filter((b) => b.locks_dining === 1)
    .map((b) => ({
      bookingNo: b.booking_no,
      bookingDate: b.booking_date,
      timeSlot: b.time_slot,
      memberName: b.member_name,
      guestCount: b.guest_count,
      dietaryTags: JSON.parse(b.dietary_tags || '[]'),
      dietaryNotes: b.dietary_notes,
      prePrepareItems: JSON.parse(b.pre_prepare_items || '[]'),
    }));

  // 雪茄房实时温湿度概况
  const cigarHumidorSummary = await db.get<any>(
    `SELECT COUNT(*) as activeLots,
            COALESCE(SUM(remaining_count), 0) as totalSticks,
            ROUND(AVG(current_temp), 1) as avgTemp,
            ROUND(AVG(current_humidity), 1) as avgHumidity
     FROM cigar_custodies
     WHERE care_status IN ('AGING', 'READY')`
  );

  const custodySummary = await db.all<any>(
    `SELECT item_type, COUNT(*) as lotCount, COALESCE(SUM(remaining_qty), 0) as qtySum
     FROM custody_items
     WHERE status = 'STORED'
     GROUP BY item_type`
  );

  const alerts = await getExpiringCustodyAlerts(30);

  return {
    todayStr,
    tomorrowStr,
    memberStats,
    revenueStats,
    upcomingBookings: upcomingBookings.map((b) => ({
      ...b,
      dietaryTags: JSON.parse(b.dietary_tags || '[]'),
      prePrepareItems: JSON.parse(b.pre_prepare_items || '[]'),
    })),
    diningDietaryWarnings,
    cigarHumidorSummary,
    custodySummary,
    expiringAlertsCount: alerts.wineTeaAlerts.length + alerts.cigarAlerts.length,
    expiringAlerts: alerts,
  };
}

/**
 * 老板移动端每日经营简报生成器（每晚推送老板微信/公众号）
 */
export async function generateBossDailyBriefing(targetDate?: string) {
  const dateStr = targetDate || formatLocalDate(new Date());

  const todayBookings = await db.get<any>(
    "SELECT COUNT(*) as cnt, COALESCE(SUM(locks_dining), 0) as diningCnt FROM bookings WHERE booking_date = ? AND status != 'CANCELLED'",
    [dateStr]
  );

  const todayRecharges = await db.get<any>(
    "SELECT COALESCE(SUM(principal_change), 0) as amt FROM wallet_logs WHERE type = 'RECHARGE' AND LEFT(created_at, 10) = ?",
    [dateStr]
  );

  const todaySales = await db.get<any>(
    "SELECT COUNT(*) as cnt, COALESCE(SUM(total_amount), 0) as amt FROM orders WHERE pay_status != 'REFUNDED' AND LEFT(created_at, 10) = ?",
    [dateStr]
  );

  const humidorAbnormal = await db.all<any>(
    "SELECT custody_no, slot_no, current_temp, current_humidity FROM cigar_custodies WHERE care_status IN ('AGING', 'READY') AND (current_temp < 16 OR current_temp > 21 OR current_humidity < 64 OR current_humidity > 72)"
  );

  const newMembers = await db.get<any>(
    'SELECT COUNT(*) as cnt FROM members WHERE LEFT(created_at, 10) = ?',
    [dateStr]
  );

  return {
    reportDate: dateStr,
    title: `【会所每日经营简报】${dateStr}`,
    metrics: {
      bookingCount: Number(todayBookings?.cnt || 0),
      diningTableBooked: Number(todayBookings?.diningCnt || 0),
      rechargeTotal: Number(todayRecharges?.amt || 0),
      orderCount: Number(todaySales?.cnt || 0),
      salesTotal: Number(todaySales?.amt || 0),
      newMemberCount: Number(newMembers?.cnt || 0),
      humidorAlerts: humidorAbnormal,
    },
    textSummary: `尊敬的董事长，今日(${dateStr})会所共接待/排期 ${todayBookings?.cnt || 0} 席（其中私房菜 ${
      todayBookings?.diningCnt || 0
    } 桌），今日新增储值 ¥${todayRecharges?.amt || 0}，消费营业额 ¥${
      todaySales?.amt || 0
    }，新入会 ${newMembers?.cnt || 0} 位，雪茄房温湿度异常仓位 ${humidorAbnormal.length} 处。`,
  };
}

/**
 * 收银日结 / 交接班业财对账试算预览
 */
export async function getShiftSettlementPreview(shiftDate?: string) {
  const dateStr = shiftDate || formatLocalDate(new Date());
  const periodStart = `${dateStr} 00:00:00`;
  const periodEnd = `${dateStr} 23:59:59`;

  const orderAgg = await db.get<any>(
    `SELECT
       SUM(CASE WHEN pay_status != 'REFUNDED' THEN 1 ELSE 0 END) as orderCount,
       SUM(CASE WHEN pay_status = 'REFUNDED' THEN 1 ELSE 0 END) as refundCount,
       COALESCE(SUM(CASE WHEN pay_status != 'REFUNDED' THEN total_amount ELSE 0 END), 0) as grossSales,
       COALESCE(SUM(CASE WHEN pay_status = 'REFUNDED' THEN total_amount ELSE 0 END), 0) as refundAmount,
       COALESCE(SUM(CASE WHEN pay_status != 'REFUNDED' THEN balance_paid_amount ELSE 0 END), 0) as balancePaidTotal,
       COALESCE(SUM(CASE WHEN pay_status != 'REFUNDED' THEN cash_paid_amount ELSE 0 END), 0) as cashPaidTotal,
       COALESCE(SUM(CASE WHEN pay_status != 'REFUNDED' THEN credit_tab_amount ELSE 0 END), 0) as creditTabTotal
     FROM orders
     WHERE LEFT(created_at, 10) = ?`,
    [dateStr]
  );

  const walletAgg = await db.get<any>(
    `SELECT
       COALESCE(SUM(CASE WHEN type = 'RECHARGE' THEN principal_change ELSE 0 END), 0) as rechargePrincipalTotal,
       COALESCE(SUM(CASE WHEN type = 'DEPOSIT_FREEZE' THEN ABS(principal_change) ELSE 0 END), 0) as depositFrozenTotal,
       COALESCE(SUM(CASE WHEN type = 'DEPOSIT_UNFREEZE' THEN principal_change ELSE 0 END), 0) as depositRefundTotal
     FROM wallet_logs
     WHERE LEFT(created_at, 10) = ?`,
    [dateStr]
  );

  const pendingRechargeRow = await db.get<any>(
    "SELECT COUNT(*) as cnt, COALESCE(SUM(principal_amount), 0) as amt FROM recharge_requests WHERE status = 'PENDING'"
  );

  return {
    shiftDate: dateStr,
    periodStart,
    periodEnd,
    orderCount: Number(orderAgg?.orderCount || 0),
    refundCount: Number(orderAgg?.refundCount || 0),
    grossSales: Number(Number(orderAgg?.grossSales || 0).toFixed(2)),
    refundAmount: Number(Number(orderAgg?.refundAmount || 0).toFixed(2)),
    balancePaidTotal: Number(Number(orderAgg?.balancePaidTotal || 0).toFixed(2)),
    cashPaidTotal: Number(Number(orderAgg?.cashPaidTotal || 0).toFixed(2)),
    creditTabTotal: Number(Number(orderAgg?.creditTabTotal || 0).toFixed(2)),
    rechargePrincipalTotal: Number(Number(walletAgg?.rechargePrincipalTotal || 0).toFixed(2)),
    depositFrozenTotal: Number(Number(walletAgg?.depositFrozenTotal || 0).toFixed(2)),
    depositRefundTotal: Number(Number(walletAgg?.depositRefundTotal || 0).toFixed(2)),
    pendingRechargeCount: Number(pendingRechargeRow?.cnt || 0),
    pendingRechargeAmount: Number(Number(pendingRechargeRow?.amt || 0).toFixed(2)),
  };
}

/**
 * 确认提交交接班 / 日结对账单
 */
export async function createShiftSettlement(input: {
  shiftDate?: string;
  operatorName: string;
  remark?: string;
}) {
  return withTransaction(async () => {
    const preview = await getShiftSettlementPreview(input.shiftDate);
    const settlementNo = generateBizNo('STL');

    const ins = await db.run(
      `INSERT INTO shift_settlements (
        settlement_no, shift_date, period_start, period_end,
        order_count, refund_count, gross_sales, refund_amount,
        balance_paid_total, cash_paid_total, credit_tab_total,
        recharge_principal_total, deposit_frozen_total, deposit_refund_total,
        operator_name, remark
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        settlementNo,
        preview.shiftDate,
        preview.periodStart,
        preview.periodEnd,
        preview.orderCount,
        preview.refundCount,
        preview.grossSales,
        preview.refundAmount,
        preview.balancePaidTotal,
        preview.cashPaidTotal,
        preview.creditTabTotal,
        preview.rechargePrincipalTotal,
        preview.depositFrozenTotal,
        preview.depositRefundTotal,
        input.operatorName,
        input.remark || `${preview.shiftDate} 日结交接班业财对账确认`,
      ]
    );

    return db.get('SELECT * FROM shift_settlements WHERE id = ?', [ins.lastInsertRowid]);
  });
}

export async function listShiftSettlements() {
  return db.all('SELECT * FROM shift_settlements ORDER BY id DESC LIMIT 30');
}

/**
 * 高净值沉睡贵宾与私藏资产关怀预警（绝不返回明文手机号）
 */
export async function getMemberCareAlerts(inactiveDays = 30) {
  const rawDays = Number(inactiveDays);
  const days = Number.isFinite(rawDays) ? Math.max(0, Math.min(365, rawDays)) : 30;
  const dormantMembers = await db.all<any>(
    `SELECT
       m.id, m.member_no, m.name, m.phone_obfuscated, m.level,
       m.balance_principal, m.balance_bonus, m.points_balance, m.created_at,
       (SELECT MAX(o.created_at) FROM orders o WHERE o.member_id = m.id AND o.pay_status != 'REFUNDED') as last_order_at,
       (SELECT MAX(b.booking_date) FROM bookings b WHERE b.member_id = m.id AND b.status != 'CANCELLED') as last_booking_date,
       (SELECT COUNT(*) FROM custody_items ci WHERE ci.member_id = m.id AND ci.status = 'STORED') as active_custody_count,
       (SELECT COALESCE(SUM(cg.remaining_count), 0) FROM cigar_custodies cg WHERE cg.member_id = m.id AND cg.care_status IN ('AGING', 'READY')) as active_cigar_sticks
     FROM members m
     WHERE m.status = 'ACTIVE'
       AND (
         m.balance_principal + m.balance_bonus > 0
         OR EXISTS (SELECT 1 FROM custody_items ci WHERE ci.member_id = m.id AND ci.status = 'STORED')
         OR EXISTS (SELECT 1 FROM cigar_custodies cg WHERE cg.member_id = m.id AND cg.care_status IN ('AGING', 'READY'))
       )
     ORDER BY (m.balance_principal + m.balance_bonus) DESC`
  );

  const cutoffMs = Date.now() - days * 86400000;
  const alerts = dormantMembers
    .map((m) => {
      const candidates = [m.last_order_at, m.last_booking_date, m.created_at]
        .filter(Boolean)
        .map((s: string) => new Date(s).getTime())
        .filter((t) => Number.isFinite(t));
      const lastActiveMs = candidates.length > 0 ? Math.max(...candidates) : 0;
      const silentDays = lastActiveMs > 0 ? Math.floor((Date.now() - lastActiveMs) / 86400000) : days;
      return {
        memberId: m.id,
        memberNo: m.member_no,
        name: m.name,
        phoneObfuscated: m.phone_obfuscated,
        level: m.level,
        totalBalance: Number((Number(m.balance_principal || 0) + Number(m.balance_bonus || 0)).toFixed(2)),
        pointsBalance: Number(m.points_balance || 0),
        activeCustodyCount: Number(m.active_custody_count || 0),
        activeCigarSticks: Number(m.active_cigar_sticks || 0),
        lastOrderAt: m.last_order_at || null,
        lastBookingDate: m.last_booking_date || null,
        silentDays,
      };
    })
    .filter((x) => x.silentDays >= days);

  return {
    inactiveDays: days,
    dormantCount: alerts.length,
    dormantMembers: alerts,
  };
}
