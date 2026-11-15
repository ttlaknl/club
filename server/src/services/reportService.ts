import { db } from '../db/database';
import { getExpiringCustodyAlerts } from './custodyService';

function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 会所运营驾驶舱看板数据
 */
export function getDashboardSummary() {
  const now = new Date();
  const todayStr = formatLocalDate(now);
  const tomorrowStr = formatLocalDate(new Date(now.getTime() + 86400000));

  const memberStats = db
    .prepare(
      `SELECT COUNT(*) as totalMembers,
              COALESCE(SUM(balance_principal + balance_bonus), 0) as totalStoredValue,
              COALESCE(SUM(points_balance), 0) as totalPointsPool,
              COALESCE(SUM(credit_used), 0) as totalCreditUnpaid
       FROM members`
    )
    .get() as any;

  const revenueStats = db
    .prepare(
      `SELECT COUNT(*) as totalOrders,
              COALESCE(SUM(total_amount), 0) as grossSales,
              COALESCE(SUM(balance_paid_amount), 0) as balancePaid,
              COALESCE(SUM(cash_paid_amount), 0) as cashPaid,
              COALESCE(SUM(credit_tab_amount), 0) as creditPaid
       FROM orders
       WHERE pay_status != 'REFUNDED'`
    )
    .get() as any;

  const upcomingBookings = db
    .prepare(
      `SELECT b.*, m.name as member_name, m.phone_obfuscated, v.name as venue_name
       FROM bookings b
       JOIN members m ON b.member_id = m.id
       JOIN venues v ON b.venue_id = v.id
       WHERE b.booking_date >= ? AND b.status != 'CANCELLED'
       ORDER BY b.booking_date ASC, b.time_slot ASC
       LIMIT 10`
    )
    .all(todayStr) as any[];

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
  const cigarHumidorSummary = db
    .prepare(
      `SELECT COUNT(*) as activeLots,
              COALESCE(SUM(remaining_count), 0) as totalSticks,
              ROUND(AVG(current_temp), 1) as avgTemp,
              ROUND(AVG(current_humidity), 1) as avgHumidity
       FROM cigar_custodies
       WHERE care_status IN ('AGING', 'READY')`
    )
    .get() as any;

  const custodySummary = db
    .prepare(
      `SELECT item_type, COUNT(*) as lotCount, COALESCE(SUM(remaining_qty), 0) as qtySum
       FROM custody_items
       WHERE status = 'STORED'
       GROUP BY item_type`
    )
    .all() as any[];

  const alerts = getExpiringCustodyAlerts(30);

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
export function generateBossDailyBriefing(targetDate?: string) {
  const dateStr = targetDate || formatLocalDate(new Date());

  const todayBookings = db
    .prepare("SELECT COUNT(*) as cnt, SUM(locks_dining) as diningCnt FROM bookings WHERE booking_date = ? AND status != 'CANCELLED'")
    .get(dateStr) as any;

  const todayRecharges = db
    .prepare("SELECT COALESCE(SUM(principal_change), 0) as amt FROM wallet_logs WHERE type = 'RECHARGE' AND substr(created_at, 1, 10) = ?")
    .get(dateStr) as any;

  const todaySales = db
    .prepare("SELECT COUNT(*) as cnt, COALESCE(SUM(total_amount), 0) as amt FROM orders WHERE pay_status != 'REFUNDED' AND substr(created_at, 1, 10) = ?")
    .get(dateStr) as any;

  const humidorAbnormal = db
    .prepare("SELECT custody_no, slot_no, current_temp, current_humidity FROM cigar_custodies WHERE care_status IN ('AGING', 'READY') AND (current_temp < 16 OR current_temp > 21 OR current_humidity < 64 OR current_humidity > 72)")
    .all() as any[];

  const newMembers = db
    .prepare("SELECT COUNT(*) as cnt FROM members WHERE substr(created_at, 1, 10) = ?")
    .get(dateStr) as any;

  return {
    reportDate: dateStr,
    title: `【会所每日经营简报】${dateStr}`,
    metrics: {
      bookingCount: todayBookings?.cnt || 0,
      diningTableBooked: todayBookings?.diningCnt || 0,
      rechargeTotal: todayRecharges?.amt || 0,
      orderCount: todaySales?.cnt || 0,
      salesTotal: todaySales?.amt || 0,
      newMemberCount: newMembers?.cnt || 0,
      humidorAlerts: humidorAbnormal,
    },
    textSummary: `尊敬的董事长，今日(${dateStr})会所共接待/排期 ${todayBookings?.cnt || 0} 席（其中私房菜 ${
      todayBookings?.diningCnt || 0
    } 桌），今日新增储值 ¥${todayRecharges?.amt || 0}，消费营业额 ¥${
      todaySales?.amt || 0
    }，新入会 ${newMembers?.cnt || 0} 位，雪茄房温湿度异常仓位 ${humidorAbnormal.length} 处。`,
  };
}
