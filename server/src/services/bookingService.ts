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
  isButlerOverride?: boolean;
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
 * 获取全部房间/包厢配置（供后台管理）
 */
export async function listAllVenues() {
  return db.all<any>('SELECT * FROM venues ORDER BY sort_order ASC, id ASC');
}

export interface UpsertVenueInput {
  code?: string;
  name: string;
  hasDiningTable: boolean;
  hasMahjongTable: boolean;
  minAdvanceDaysForDining?: number;
  maxGuests?: number;
  packagePrice?: number;
  description?: string;
  sortOrder?: number;
  status?: 'AVAILABLE' | 'MAINTENANCE' | 'DISABLED';
}

export async function createVenue(input: UpsertVenueInput) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('房间/包厢名称不能为空');
  if (!input.hasDiningTable && !input.hasMahjongTable) {
    throw new Error('请至少启用「私宴餐桌」或「棋牌麻将桌」其中一项功能');
  }
  const code =
    String(input.code || '').trim() ||
    `ROOM_${Date.now().toString(36).toUpperCase()}_${Math.floor(Math.random() * 90 + 10)}`;
  const dup = await db.get('SELECT id FROM venues WHERE code = ?', [code]);
  if (dup) throw new Error(`房间编码 ${code} 已存在，请更换`);

  const maxSortRow = (await db.get<{ m: number }>('SELECT COALESCE(MAX(sort_order), 0) as m FROM venues')) || { m: 0 };
  const sortOrder = input.sortOrder ?? maxSortRow.m + 1;
  const info = await db.run(
    `INSERT INTO venues (
      code, name, has_dining_table, has_mahjong_table, min_advance_days_for_dining,
      max_guests, package_price, description, sort_order, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      code,
      name,
      input.hasDiningTable ? 1 : 0,
      input.hasMahjongTable ? 1 : 0,
      Math.max(0, Number(input.minAdvanceDaysForDining ?? (input.hasDiningTable ? 1 : 0))),
      Math.max(1, Number(input.maxGuests ?? 10)),
      Math.max(0, Number(input.packagePrice ?? 0)),
      String(input.description || '').trim(),
      Number(sortOrder),
      input.status || 'AVAILABLE',
    ]
  );
  return db.get('SELECT * FROM venues WHERE id = ?', [info.lastInsertRowid]);
}

export async function updateVenue(id: number, input: Partial<UpsertVenueInput>) {
  const existing = await db.get<any>('SELECT * FROM venues WHERE id = ?', [id]);
  if (!existing) throw new Error('房间/包厢不存在');

  const name = input.name !== undefined ? String(input.name).trim() : existing.name;
  if (!name) throw new Error('房间/包厢名称不能为空');

  const hasDining =
    input.hasDiningTable !== undefined ? (input.hasDiningTable ? 1 : 0) : existing.has_dining_table;
  const hasMahjong =
    input.hasMahjongTable !== undefined ? (input.hasMahjongTable ? 1 : 0) : existing.has_mahjong_table;
  if (!hasDining && !hasMahjong) {
    throw new Error('请至少保留「私宴餐桌」或「棋牌麻将桌」其中一项功能');
  }

  const code = input.code !== undefined ? String(input.code).trim() || existing.code : existing.code;
  if (code !== existing.code) {
    const dup = await db.get('SELECT id FROM venues WHERE code = ? AND id != ?', [code, id]);
    if (dup) throw new Error(`房间编码 ${code} 已被其他房间占用`);
  }

  const nextStatus = input.status ?? existing.status;
  if (!['AVAILABLE', 'MAINTENANCE', 'DISABLED'].includes(nextStatus)) {
    throw new Error('无效的房间状态');
  }

  await db.run(
    `UPDATE venues SET
      code = ?,
      name = ?,
      has_dining_table = ?,
      has_mahjong_table = ?,
      min_advance_days_for_dining = ?,
      max_guests = ?,
      package_price = ?,
      description = ?,
      sort_order = ?,
      status = ?
     WHERE id = ?`,
    [
      code,
      name,
      hasDining,
      hasMahjong,
      input.minAdvanceDaysForDining !== undefined
        ? Math.max(0, Number(input.minAdvanceDaysForDining))
        : existing.min_advance_days_for_dining,
      input.maxGuests !== undefined ? Math.max(1, Number(input.maxGuests)) : existing.max_guests,
      input.packagePrice !== undefined ? Math.max(0, Number(input.packagePrice)) : existing.package_price,
      input.description !== undefined ? String(input.description).trim() : existing.description,
      input.sortOrder !== undefined ? Number(input.sortOrder) : existing.sort_order,
      nextStatus,
      id,
    ]
  );
  return db.get('SELECT * FROM venues WHERE id = ?', [id]);
}

export async function deleteVenue(id: number) {
  const existing = await db.get<any>('SELECT * FROM venues WHERE id = ?', [id]);
  if (!existing) throw new Error('房间/包厢不存在');

  const activeCnt =
    (
      await db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM bookings WHERE venue_id = ? AND status NOT IN ('CANCELLED', 'COMPLETED')",
        [id]
      )
    )?.cnt || 0;
  if (activeCnt > 0) {
    throw new Error(`该房间仍有 ${activeCnt} 笔未完结预订，请先撤席/完结后再操作，或将房间状态设为「停用」`);
  }

  const totalCnt =
    (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM bookings WHERE venue_id = ?', [id]))?.cnt || 0;
  if (totalCnt > 0) {
    throw new Error('该房间存在历史预订台账记录，为保证账目完整请勿物理删除，可将状态切换为「停用」');
  }

  await db.run('DELETE FROM venues WHERE id = ?', [id]);
  return { deletedId: id, name: existing.name };
}

/**
 * 查询某日各包厢可用状态（动态读取 venues 表中所有启用房间）
 */
export async function getVenueAvailability(bookingDate: string) {
  const allVenues = await db.all<any>('SELECT * FROM venues ORDER BY sort_order ASC, id ASC');
  const venues = allVenues.filter((v) => v.status === 'AVAILABLE');
  const existing = await db.all<any>(
    `SELECT b.*, m.name as member_name, m.phone_obfuscated
     FROM bookings b
     JOIN members m ON b.member_id = m.id
     WHERE b.booking_date = ? AND b.status NOT IN ('CANCELLED')`,
    [bookingDate]
  );

  const today = getTodayDateStr();
  const daysDiff = calcDaysDiff(bookingDate, today);

  const slots: TimeSlot[] = ['LUNCH', 'DINNER'];
  const slotStatus: Record<string, any> = {};

  for (const slot of slots) {
    const rooms = venues.map((v) => {
      const occupied = existing.find((b) => b.venue_id === v.id && slotsConflict(b.time_slot, slot));
      return {
        venueId: v.id,
        code: v.code,
        name: v.name,
        hasDining: v.has_dining_table === 1,
        hasMahjong: v.has_mahjong_table === 1,
        minAdvanceDaysForDining: Number(v.min_advance_days_for_dining || 0),
        maxGuests: Number(v.max_guests || 10),
        packagePrice: Number(v.package_price || 0),
        available: !occupied,
        booking: occupied || null,
      };
    });

    const diningRooms = rooms.filter((r) => r.hasDining);
    const freeDiningRooms = diningRooms.filter((r) => r.available);
    const eligibleDiningRooms = freeDiningRooms.filter((r) => daysDiff >= r.minAdvanceDaysForDining);
    const mahjongRooms = rooms.filter((r) => r.hasMahjong);
    const availableMahjongRooms = mahjongRooms.filter((r) => r.available);

    let diningOccupiedReason = '';
    if (diningRooms.length === 0) {
      diningOccupiedReason = '当前暂无开放餐饮包厢';
    } else if (freeDiningRooms.length === 0) {
      const allLockedByDining = diningRooms.every((r) => r.booking?.locks_dining);
      diningOccupiedReason = allLockedByDining
        ? '当场私房菜包厢已全数预订'
        : '餐饮包厢棋牌桌已被占用';
    } else if (eligibleDiningRooms.length === 0) {
      const minDays = Math.min(...freeDiningRooms.map((r) => r.minAdvanceDaysForDining));
      diningOccupiedReason = `餐饮需至少提前${minDays}天预订`;
    }

    const room1 = rooms[0] || null;
    const room2 = rooms[1] || null;

    slotStatus[slot] = {
      rooms,
      diningAvailable: eligibleDiningRooms.length > 0,
      diningAdvanceAllowed:
        diningRooms.length > 0 && diningRooms.some((r) => daysDiff >= r.minAdvanceDaysForDining),
      diningOccupiedReason,
      totalDiningCount: diningRooms.length,
      availableDiningCount: eligibleDiningRooms.length,
      totalMahjongCount: mahjongRooms.length,
      availableMahjongCount: availableMahjongRooms.length,
      room1Available: room1 ? room1.available : false,
      room2Available: room2 ? room2.available : false,
      room1Booking: room1?.booking || null,
      room2Booking: room2?.booking || null,
    };
  }

  return {
    bookingDate,
    daysFromToday: daysDiff,
    venues,
    allVenues,
    slots: slotStatus,
  };
}

/**
 * 创建包厢预订（动态读取启用房间资源 + 餐饮提前天数校验 + 防撞单锁房 + 饮食禁忌 + 定金冻结）
 */
export async function createBooking(input: CreateBookingInput) {
  return withTransaction(async () => {
    const member = await db.get<any>('SELECT * FROM members WHERE id = ? FOR UPDATE', [input.memberId]);
    if (!member) throw new Error('会员不存在');

    const today = getTodayDateStr();
    const daysDiff = calcDaysDiff(input.bookingDate, today);
    if (daysDiff < 0) {
      throw new Error('无法预订过去的日期');
    }

    const activeVenues = await db.all<any>(
      "SELECT * FROM venues WHERE status = 'AVAILABLE' ORDER BY sort_order ASC, id ASC FOR UPDATE"
    );
    if (activeVenues.length === 0) {
      throw new Error('会所当前暂无可用房间/包厢，请先在后台启用房间');
    }

    const isDining = input.serviceType === 'DINING_WITH_MAHJONG' || input.serviceType === 'DINING_ONLY';

    const activeBookings = await db.all<any>(
      "SELECT * FROM bookings WHERE booking_date = ? AND status != 'CANCELLED' FOR UPDATE",
      [input.bookingDate]
    );

    let targetVenue: any = null;

    if (input.venueId) {
      targetVenue = activeVenues.find((v) => v.id === Number(input.venueId));
      if (!targetVenue) {
        throw new Error('指定房间不存在或当前未处于可用状态');
      }
      if (isDining && !targetVenue.has_dining_table) {
        throw new Error(`「${targetVenue.name}」未配置私宴餐桌，无法用于餐饮预订`);
      }
      if (!isDining && !targetVenue.has_mahjong_table) {
        throw new Error(`「${targetVenue.name}」未配置棋牌桌`);
      }
      const minAdv = Number(targetVenue.min_advance_days_for_dining ?? 1);
      if (isDining && daysDiff < minAdv && !input.isButlerOverride) {
        throw new Error(`私房菜餐饮需至少提前${minAdv}天预订（如需今日临时加桌，请联系管家特批）`);
      }
      const conflict = activeBookings.find(
        (b) => b.venue_id === targetVenue.id && slotsConflict(b.time_slot, input.timeSlot)
      );
      if (conflict) {
        throw new Error(`该时段「${targetVenue.name}」已被预订`);
      }
    } else if (isDining) {
      const allDining = activeVenues.filter((v) => v.has_dining_table === 1);
      if (allDining.length === 0) {
        throw new Error('会所当前未设置可提供餐饮服务的包厢');
      }
      const orderedDining =
        input.serviceType === 'DINING_WITH_MAHJONG'
          ? [
              ...allDining.filter((v) => v.has_mahjong_table === 1),
              ...allDining.filter((v) => v.has_mahjong_table !== 1),
            ]
          : allDining;

      const minAdvNeeded = Math.min(...orderedDining.map((v) => Number(v.min_advance_days_for_dining ?? 1)));
      const advanceAllowed = input.isButlerOverride
        ? orderedDining
        : orderedDining.filter((v) => daysDiff >= Number(v.min_advance_days_for_dining ?? 1));
      if (advanceAllowed.length === 0) {
        throw new Error(`私房菜餐饮需至少提前${minAdvNeeded}天预订（如需今日临时加桌，请联系管家特批）`);
      }

      targetVenue = advanceAllowed.find(
        (v) => !activeBookings.some((b) => b.venue_id === v.id && slotsConflict(b.time_slot, input.timeSlot))
      );
      if (!targetVenue) {
        throw new Error('该时段所有餐饮包厢均已被占用，您可加入满座候补排队');
      }
    } else {
      const mahjongCandidates = [
        ...activeVenues.filter((v) => v.has_mahjong_table === 1 && v.has_dining_table === 0),
        ...activeVenues.filter((v) => v.has_mahjong_table === 1 && v.has_dining_table === 1),
      ];
      if (mahjongCandidates.length === 0) {
        throw new Error('会所当前未设置可提供棋牌服务的房间');
      }
      targetVenue = mahjongCandidates.find(
        (v) => !activeBookings.some((b) => b.venue_id === v.id && slotsConflict(b.time_slot, input.timeSlot))
      );
      if (!targetVenue) {
        throw new Error(`该时段全会所 ${mahjongCandidates.length} 桌棋牌均已订满`);
      }
    }

    const targetVenueId = targetVenue.id;

    let depositAmt = 0;
    let depositStatus = 'NONE';
    if (isDining && input.freezeDeposit) {
      depositAmt = input.depositAmount ?? 1000;
      if (depositAmt > 0) {
        if (member.balance_principal < depositAmt) {
          throw new Error(`储值本金不足 ¥${depositAmt}，无法冻结餐饮预约定金`);
        }
        await db.run('UPDATE members SET balance_principal = balance_principal - ? WHERE id = ?', [
          depositAmt,
          member.id,
        ]);
        const updatedBal = member.balance_principal - depositAmt + member.balance_bonus;
        await db.run(
          `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
           VALUES (?, 'DEPOSIT_FREEZE', ?, 0, ?, 'BALANCE', 'SYSTEM', ?)`,
          [member.id, -depositAmt, updatedBal, `餐饮预订 ${input.bookingDate} 冻结预约定金`]
        );
        depositStatus = 'FROZEN';
      }
    }

    const locksDining = isDining ? 1 : 0;
    const locksMahjong =
      input.serviceType === 'DINING_ONLY' ? 0 : targetVenue.has_mahjong_table ? 1 : 0;

    const bookingNo = generateBizNo('BK');
    const info = await db.run(
      `INSERT INTO bookings (
        booking_no, member_id, venue_id, service_type, booking_date, time_slot,
        locks_dining, locks_mahjong, guest_count, dietary_tags, dietary_notes,
        pre_prepare_items, deposit_amount, deposit_status, is_butler_override, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED')`,
      [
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
        input.isButlerOverride ? 1 : 0,
      ]
    );

    if (isDining && (input.syncDietaryToProfile ?? true)) {
      const pref = JSON.stringify({
        tags: input.dietaryTags || [],
        notes: input.dietaryNotes || '',
      });
      await db.run('UPDATE members SET dietary_preferences = ? WHERE id = ?', [pref, member.id]);
    }

    if (isDining) {
      const myWaitlists = await db.all<any>(
        "SELECT id, time_slot FROM booking_waitlists WHERE member_id = ? AND target_date = ? AND status IN ('WAITING', 'NOTIFIED')",
        [member.id, input.bookingDate]
      );
      for (const w of myWaitlists) {
        if (slotsConflict(w.time_slot, input.timeSlot)) {
          await db.run("UPDATE booking_waitlists SET status = 'CONVERTED' WHERE id = ?", [w.id]);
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

    await db.run(
      `INSERT INTO system_notifications (target_role, category, title, content, related_id)
       VALUES ('STAFF', 'BOOKING_CREATED', ?, ?, ?)`,
      [
        `新席位预订 ${bookingNo} · ${member.name}`,
        `${input.bookingDate} ${slotText} · ${targetVenue.name}(${serviceText}) · ${input.guestCount || (isDining ? 6 : 4)}位${dietarySummary}${prepSummary}`,
        bookingId,
      ]
    );

    const smsResult = await dispatchSmsSecurely(member.phone_obfuscated, 'SMS_BOOKING_CONFIRMED', {
      bookingNo,
      date: input.bookingDate,
      slot: input.timeSlot,
    });

    return {
      booking: await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]),
      smsNotice: smsResult,
    };
  });
}

/**
 * 取消预订（含定金退改判断：提前>=1天退还，当天临期扣除损耗费；并触发候补检查）
 */
export async function cancelBooking(bookingId: number, forfeitOnLateCancel = true) {
  return withTransaction(async () => {
    const booking = await db.get<any>('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    if (!booking) throw new Error('预订记录不存在');
    if (booking.status === 'CANCELLED') throw new Error('该预订已取消');

    const today = getTodayDateStr();
    const daysDiff = calcDaysDiff(booking.booking_date, today);

    let newDepositStatus = booking.deposit_status;
    let refundMessage = '已取消预订';

    if (booking.deposit_status === 'FROZEN' && booking.deposit_amount > 0) {
      const member = await db.get<any>('SELECT * FROM members WHERE id = ? FOR UPDATE', [booking.member_id]);
      if (daysDiff < 1 && forfeitOnLateCancel) {
        newDepositStatus = 'FORFEITED';
        refundMessage = `因当日临期取消，已按约定扣除备菜定金 ¥${booking.deposit_amount}`;
      } else {
        await db.run('UPDATE members SET balance_principal = balance_principal + ? WHERE id = ?', [
          booking.deposit_amount,
          member.id,
        ]);
        const newBal = member.balance_principal + booking.deposit_amount + member.balance_bonus;
        await db.run(
          `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, payment_channel, operator_name, remark)
           VALUES (?, 'DEPOSIT_UNFREEZE', ?, 0, ?, 'BALANCE', 'SYSTEM', ?)`,
          [member.id, booking.deposit_amount, newBal, `预订 ${booking.booking_no} 提前取消退还定金`]
        );
        newDepositStatus = 'REFUNDED';
        refundMessage = `已全额退还定金 ¥${booking.deposit_amount} 至会员储值账户`;
      }
    }

    await db.run("UPDATE bookings SET status = 'CANCELLED', deposit_status = ? WHERE id = ?", [
      newDepositStatus,
      bookingId,
    ]);

    await db.run(
      `INSERT INTO system_notifications (target_role, category, title, content, related_id)
       VALUES ('STAFF', 'BOOKING_CANCELLED', ?, ?, ?)`,
      [
        `预订取消 ${booking.booking_no}`,
        `${booking.booking_date} ${booking.time_slot === 'LUNCH' ? '午席' : booking.time_slot === 'DINNER' ? '晚席' : '全天'} 已取消（${refundMessage}）`,
        bookingId,
      ]
    );

    const waitlistsAll = await db.all<any>(
      `SELECT w.*, m.name as member_name, m.phone_obfuscated
       FROM booking_waitlists w
       JOIN members m ON w.member_id = m.id
       WHERE w.target_date = ? AND w.status = 'WAITING'
       ORDER BY w.id ASC`,
      [booking.booking_date]
    );

    const waitlists = waitlistsAll.filter((w) => slotsConflict(w.time_slot, booking.time_slot));

    if (waitlists.length > 0 && booking.locks_dining) {
      const cancelledVenue = await db.get<any>('SELECT name FROM venues WHERE id = ?', [booking.venue_id]);
      const venueLabel = cancelledVenue?.name || '私宴包厢';
      const first = waitlists[0];
      await db.run("UPDATE booking_waitlists SET status = 'NOTIFIED' WHERE id = ?", [first.id]);
      const slotLabel = booking.time_slot === 'LUNCH' ? '午席' : booking.time_slot === 'DINNER' ? '晚席' : '全天';
      await db.run(
        `INSERT INTO system_notifications (target_role, target_member_id, category, title, content, related_id)
         VALUES ('MEMBER', ?, 'WAITLIST_AVAILABLE', ?, ?, ?)`,
        [
          first.member_id,
          `候补席位已空出 · ${booking.booking_date} ${slotLabel}`,
          `您排队的 ${booking.booking_date} ${slotLabel}「${venueLabel}」已有席位释放，请尽快确认锁席。`,
          first.id,
        ]
      );
      await db.run(
        `INSERT INTO system_notifications (target_role, category, title, content, related_id)
         VALUES ('STAFF', 'WAITLIST_AVAILABLE', ?, ?, ?)`,
        [
          `候补顺位通知 · ${first.member_name}`,
          `${booking.booking_date} ${slotLabel} 释放席位，系统已自动短信及站内通知顺位首位「${first.member_name}」。`,
          first.id,
        ]
      );
      await dispatchSmsSecurely(first.phone_obfuscated, 'SMS_WAITLIST_AVAILABLE', {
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
export async function joinWaitlist(input: {
  memberId: number;
  targetDate: string;
  timeSlot: TimeSlot;
  guestCount: number;
  dietaryTags: string[];
  dietaryNotes: string;
}) {
  const info = await db.run(
    `INSERT INTO booking_waitlists (member_id, target_date, time_slot, guest_count, dietary_tags, dietary_notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      input.memberId,
      input.targetDate,
      input.timeSlot,
      input.guestCount || 6,
      JSON.stringify(input.dietaryTags || []),
      input.dietaryNotes || '',
    ]
  );
  return db.get('SELECT * FROM booking_waitlists WHERE id = ?', [info.lastInsertRowid]);
}
