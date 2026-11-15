import { db, withTransaction } from '../db/database';
import { generateBizNo } from '../utils/security';
import { dispatchSmsSecurely } from '../utils/smsGateway';

export type ServiceType = 'DINING_WITH_MAHJONG' | 'DINING_ONLY' | 'MAHJONG_ONLY';
export type TimeSlot = 'LUNCH' | 'DINNER' | 'FULL_DAY';

export interface CreateBookingInput {
  memberId: number;
  venueId?: number;
  serviceType: ServiceType;
  bookingDate: string; // YYYY-MM-DD
  timeSlot: TimeSlot;
  guestCount: number;
  dietaryTags: string[];
  dietaryNotes: string;
  prePrepareItems?: string[];
  freezeDeposit?: boolean;
  depositAmount?: number;
  isButlerOverride?: boolean; // 管家特批，可突破提前1天限制
  syncDietaryToProfile?: boolean;
}

function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function calcDaysDiff(targetDateStr: string, todayStr: string): number {
  const t1 = new Date(`${targetDateStr}T00:00:00`).getTime();
  const t2 = new Date(`${todayStr}T00:00:00`).getTime();
  return Math.round((t1 - t2) / 86400000);
}

function slotsConflict(slotA: TimeSlot, slotB: TimeSlot): boolean {
  if (slotA === 'FULL_DAY' || slotB === 'FULL_DAY') return true;
  return slotA === slotB;
}

/**
 * 查询某日各包厢可用状态（1桌餐饮 + 含餐厅共2桌棋牌）
 */
export function getVenueAvailability(bookingDate: string) {
  const venues = db.prepare('SELECT * FROM venues ORDER BY id ASC').all() as any[];
  const existing = db
    .prepare(
      `SELECT b.*, m.name as member_name, m.phone_obfuscated
       FROM bookings b
       JOIN members m ON b.member_id = m.id
       WHERE b.booking_date = ? AND b.status NOT IN ('CANCELLED')`
    )
    .all(bookingDate) as any[];

  const today = getTodayDateStr();
  const daysDiff = calcDaysDiff(bookingDate, today);

  const slots: TimeSlot[] = ['LUNCH', 'DINNER'];
  const slotStatus: Record<string, any> = {};

  for (const slot of slots) {
    const room1Occupied = existing.find(
      (b) => b.venue_id === 1 && slotsConflict(b.time_slot, slot)
    );
    const room2Occupied = existing.find(
      (b) => b.venue_id === 2 && slotsConflict(b.time_slot, slot)
    );

    slotStatus[slot] = {
      diningAvailable: !room1Occupied && daysDiff >= 1,
      diningAdvanceAllowed: daysDiff >= 1,
      diningOccupiedReason: room1Occupied
        ? room1Occupied.locks_dining
          ? '当场私房菜已预订'
          : '1号包厢棋牌桌已被单订'
        : daysDiff < 1
        ? '餐饮需至少提前1天预订'
        : '',
      room1Available: !room1Occupied,
      room2Available: !room2Occupied,
      availableMahjongCount: (room1Occupied ? 0 : 1) + (room2Occupied ? 0 : 1),
      room1Booking: room1Occupied || null,
      room2Booking: room2Occupied || null,
    };
  }

  return {
    bookingDate,
    daysFromToday: daysDiff,
    venues,
    slots: slotStatus,
  };
}

/**
 * 创建包厢预订（强制执行：1桌餐饮提前1天 + 餐麻防撞单锁房 + 饮食禁忌 + 定金冻结）
 */
export function createBooking(input: CreateBookingInput) {
  return withTransaction(() => {
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(input.memberId) as any;
    if (!member) throw new Error('会员不存在');

    const today = getTodayDateStr();
    const daysDiff = calcDaysDiff(input.bookingDate, today);
    if (daysDiff < 0) {
      throw new Error('无法预订过去的日期');
    }

    const isDining = input.serviceType === 'DINING_WITH_MAHJONG' || input.serviceType === 'DINING_ONLY';

    // 规则1：餐饮（仅1桌）至少提前1天预订校验
    if (isDining && daysDiff < 1 && !input.isButlerOverride) {
      throw new Error('私房菜餐饮需至少提前1天预订（如需今日临时加桌，请联系管家特批）');
    }

    // 读取当天未取消的所有预订
    const activeBookings = db
      .prepare("SELECT * FROM bookings WHERE booking_date = ? AND status != 'CANCELLED'")
      .all(input.bookingDate) as any[];

    let targetVenueId = input.venueId;

    if (isDining) {
      // 餐饮必须在1号餐饮棋牌综合包厢
      targetVenueId = 1;
      const conflict1 = activeBookings.find(
        (b) => b.venue_id === 1 && slotsConflict(b.time_slot, input.timeSlot)
      );
      if (conflict1) {
        throw new Error('该时段「澜庭」餐饮包厢（1号厅）已被占用，您可加入满座候补排队');
      }
    } else {
      // 仅棋牌预订：优先分配指定场地；未指定则优先分配2号独立棋牌室，再尝试1号综合包厢棋牌桌
      if (targetVenueId) {
        const conflict = activeBookings.find(
          (b) => b.venue_id === targetVenueId && slotsConflict(b.time_slot, input.timeSlot)
        );
        if (conflict) {
          throw new Error(`该时段 ${targetVenueId}号厅棋牌桌已被预订`);
        }
      } else {
        const conflict2 = activeBookings.find(
          (b) => b.venue_id === 2 && slotsConflict(b.time_slot, input.timeSlot)
        );
        if (!conflict2) {
          targetVenueId = 2;
        } else {
          const conflict1 = activeBookings.find(
            (b) => b.venue_id === 1 && slotsConflict(b.time_slot, input.timeSlot)
          );
          if (!conflict1) {
            targetVenueId = 1;
          } else {
            throw new Error('该时段全会所 2 桌棋牌均已订满');
          }
        }
      }
    }

    // 若订餐且开启定金冻结，默认冻结1000元（后台可传参定制）
    let depositAmt = 0;
    let depositStatus = 'NONE';
    if (isDining && input.freezeDeposit) {
      depositAmt = input.depositAmount ?? 1000;
      if (depositAmt > 0) {
        if (member.balance_principal < depositAmt) {
          throw new Error(`储值本金不足 ¥${depositAmt}，无法冻结餐饮预约定金`);
        }
        db.prepare('UPDATE members SET balance_principal = balance_principal - ? WHERE id = ?').run(
          depositAmt,
          member.id
        );
        const updatedBal = member.balance_principal - depositAmt + member.balance_bonus;
        db.prepare(
          `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
           VALUES (?, 'DEPOSIT_FREEZE', ?, 0, ?, 'BALANCE', 'SYSTEM', ?)`
        ).run(member.id, -depositAmt, updatedBal, `餐饮预订 ${input.bookingDate} 冻结预约定金`);
        depositStatus = 'FROZEN';
      }
    }

    const locksDining = isDining ? 1 : 0;
    // 餐饮连带占用1号棋牌桌（或纯餐饮也锁死1号厅防干扰），纯棋牌锁对应包厢棋牌桌
    const locksMahjong = input.serviceType === 'DINING_ONLY' ? 0 : 1;

    const bookingNo = generateBizNo('BK');
    const info = db
      .prepare(
        `INSERT INTO bookings (
          booking_no, member_id, venue_id, service_type, booking_date, time_slot,
          locks_dining, locks_mahjong, guest_count, dietary_tags, dietary_notes,
          pre_prepare_items, deposit_amount, deposit_status, is_butler_override, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED')`
      )
      .run(
        bookingNo,
        member.id,
        targetVenueId,
        input.serviceType,
        input.bookingDate,
        input.timeSlot,
        locksDining,
        locksMahjong,
        input.guestCount || (isDining ? 6 : 4),
        JSON.stringify(input.dietaryTags || []),
        input.dietaryNotes || '',
        JSON.stringify(input.prePrepareItems || []),
        depositAmt,
        depositStatus,
        input.isButlerOverride ? 1 : 0
      );

    // 自动沉淀饮食禁忌到会员档案
    if (isDining && (input.syncDietaryToProfile ?? true)) {
      const pref = JSON.stringify({
        tags: input.dietaryTags || [],
        notes: input.dietaryNotes || '',
      });
      db.prepare('UPDATE members SET dietary_preferences = ? WHERE id = ?').run(pref, member.id);
    }

    // 若该会员此前在同日同餐段有餐饮候补排队，订餐成功后自动核销为 CONVERTED
    if (isDining) {
      const myWaitlists = db
        .prepare("SELECT id, time_slot FROM booking_waitlists WHERE member_id = ? AND target_date = ? AND status IN ('WAITING', 'NOTIFIED')")
        .all(member.id, input.bookingDate) as any[];
      for (const w of myWaitlists) {
        if (slotsConflict(w.time_slot, input.timeSlot)) {
          db.prepare("UPDATE booking_waitlists SET status = 'CONVERTED' WHERE id = ?").run(w.id);
        }
      }
    }

    const bookingId = Number(info.lastInsertRowid);
    const slotText = input.timeSlot === 'LUNCH' ? '午席' : input.timeSlot === 'DINNER' ? '晚席' : '全天包席';
    const serviceText =
      input.serviceType === 'DINING_WITH_MAHJONG'
        ? '私宴兼棋牌'
        : input.serviceType === 'DINING_ONLY'
        ? '仅私宴'
        : '独立棋牌';
    const dietarySummary =
      isDining && ((input.dietaryTags && input.dietaryTags.length > 0) || input.dietaryNotes)
        ? ` | 后厨忌口：${(input.dietaryTags || []).join('、')}${input.dietaryNotes ? `（${input.dietaryNotes}）` : ''}`
        : '';
    const prepSummary =
      input.prePrepareItems && input.prePrepareItems.length > 0
        ? ` | 提前备席：${input.prePrepareItems.join('、')}`
        : '';

    // 自动向会所管家与后厨工作台推送新预订消息
    db.prepare(
      `INSERT INTO system_notifications (target_role, category, title, content, related_id)
       VALUES ('STAFF', 'BOOKING_CREATED', ?, ?, ?)`
    ).run(
      `新席位预订 ${bookingNo} · ${member.name}`,
      `${input.bookingDate} ${slotText} · ${targetVenueId}号厅(${serviceText}) · ${input.guestCount || (isDining ? 6 : 4)}位${dietarySummary}${prepSummary}`,
      bookingId
    );

    // 底层安全还原手机号发送预订成功提醒短信
    const smsResult = dispatchSmsSecurely(member.phone_obfuscated, 'SMS_BOOKING_CONFIRMED', {
      bookingNo,
      date: input.bookingDate,
      slot: input.timeSlot,
    });

    return {
      booking: db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId),
      smsNotice: smsResult,
    };
  });
}

/**
 * 取消预订（含定金退改判断：提前>=1天退还，当天临期扣除损耗费；并触发候补检查）
 */
export function cancelBooking(bookingId: number, forfeitOnLateCancel = true) {
  return withTransaction(() => {
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as any;
    if (!booking) throw new Error('预订记录不存在');
    if (booking.status === 'CANCELLED') throw new Error('该预订已取消');

    const today = getTodayDateStr();
    const daysDiff = calcDaysDiff(booking.booking_date, today);

    let newDepositStatus = booking.deposit_status;
    let refundMessage = '已取消预订';

    if (booking.deposit_status === 'FROZEN' && booking.deposit_amount > 0) {
      const member = db.prepare('SELECT * FROM members WHERE id = ?').get(booking.member_id) as any;
      if (daysDiff < 1 && forfeitOnLateCancel) {
        // 当天临时取消，扣除备菜定金
        newDepositStatus = 'FORFEITED';
        refundMessage = `因当日临期取消，已按约定扣除备菜定金 ¥${booking.deposit_amount}`;
      } else {
        // 提前1天以上取消，全额退还储值本金
        db.prepare('UPDATE members SET balance_principal = balance_principal + ? WHERE id = ?').run(
          booking.deposit_amount,
          member.id
        );
        const newBal = member.balance_principal + booking.deposit_amount + member.balance_bonus;
        db.prepare(
          `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
           VALUES (?, 'DEPOSIT_UNFREEZE', ?, 0, ?, 'BALANCE', 'SYSTEM', ?)`
        ).run(member.id, booking.deposit_amount, newBal, `预订 ${booking.booking_no} 提前取消退还定金`);
        newDepositStatus = 'REFUNDED';
        refundMessage = `已全额退还定金 ¥${booking.deposit_amount} 至会员储值账户`;
      }
    }

    db.prepare("UPDATE bookings SET status = 'CANCELLED', deposit_status = ? WHERE id = ?").run(
      newDepositStatus,
      bookingId
    );

    db.prepare(
      `INSERT INTO system_notifications (target_role, category, title, content, related_id)
       VALUES ('STAFF', 'BOOKING_CANCELLED', ?, ?, ?)`
    ).run(
      `预订取消 ${booking.booking_no}`,
      `${booking.booking_date} ${booking.time_slot === 'LUNCH' ? '午席' : booking.time_slot === 'DINNER' ? '晚席' : '全天'} 已取消（${refundMessage}）`,
      bookingId
    );

    // 检查是否有同日期同时段的候补排队会员（严格按 slotsConflict 匹配餐段，避免午席取消误通知晚席候补）
    const waitlistsAll = db
      .prepare(
        `SELECT w.*, m.name as member_name, m.phone_obfuscated
         FROM booking_waitlists w
         JOIN members m ON w.member_id = m.id
         WHERE w.target_date = ? AND w.status = 'WAITING'
         ORDER BY w.id ASC`
      )
      .all(booking.booking_date) as any[];

    const waitlists = waitlistsAll.filter((w) => slotsConflict(w.time_slot, booking.time_slot));

    if (waitlists.length > 0 && booking.locks_dining) {
      // 通知顺位第一位匹配时段的候补贵宾
      const first = waitlists[0];
      db.prepare("UPDATE booking_waitlists SET status = 'NOTIFIED' WHERE id = ?").run(first.id);
      const slotLabel = booking.time_slot === 'LUNCH' ? '午席' : booking.time_slot === 'DINNER' ? '晚席' : '全天';
      db.prepare(
        `INSERT INTO system_notifications (target_role, target_member_id, category, title, content, related_id)
         VALUES ('MEMBER', ?, 'WAITLIST_AVAILABLE', ?, ?, ?)`
      ).run(
        first.member_id,
        `候补席位已空出 · ${booking.booking_date} ${slotLabel}`,
        `您排队的 ${booking.booking_date} ${slotLabel}「澜庭」壹号私宴厅已有席位释放，请尽快确认锁席。`,
        first.id
      );
      db.prepare(
        `INSERT INTO system_notifications (target_role, category, title, content, related_id)
         VALUES ('STAFF', 'WAITLIST_AVAILABLE', ?, ?, ?)`
      ).run(
        `候补顺位通知 · ${first.member_name}`,
        `${booking.booking_date} ${slotLabel} 释放席位，系统已自动短信及站内通知顺位首位「${first.member_name}」。`,
        first.id
      );
      dispatchSmsSecurely(first.phone_obfuscated, 'SMS_WAITLIST_AVAILABLE', {
        date: booking.booking_date,
        slot: booking.time_slot,
      });
    }

    return {
      message: refundMessage,
      notifiedWaitlistCount: waitlists.length > 0 && booking.locks_dining ? 1 : 0,
      waitlists,
    };
  });
}

/**
 * 加入满座餐饮候补队列
 */
export function joinWaitlist(input: {
  memberId: number;
  targetDate: string;
  timeSlot: TimeSlot;
  guestCount: number;
  dietaryTags: string[];
  dietaryNotes: string;
}) {
  const info = db
    .prepare(
      `INSERT INTO booking_waitlists (member_id, target_date, time_slot, guest_count, dietary_tags, dietary_notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.memberId,
      input.targetDate,
      input.timeSlot,
      input.guestCount || 6,
      JSON.stringify(input.dietaryTags || []),
      input.dietaryNotes || ''
    );
  return db.prepare('SELECT * FROM booking_waitlists WHERE id = ?').get(info.lastInsertRowid);
}
