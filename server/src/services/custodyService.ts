import { db, withTransaction } from '../db/database';
import { generateBizNo } from '../utils/security';

/**
 * 存酒/存茶分次取用核销（支持上传液面实拍图）
 */
export async function takeCustodyItem(input: {
  custodyId: number;
  actionType: 'TAKE_IN_STORE' | 'TAKE_AWAY' | 'ADJUST';
  consumeQty: number;
  bookingId?: number;
  operatorName?: string;
  proofPhoto?: string;
  remark?: string;
}) {
  return withTransaction(async () => {
    if (input.consumeQty <= 0) throw new Error('取用数量必须大于0');
    const item = await db.get<any>(
      "SELECT * FROM custody_items WHERE id = ? AND status = 'STORED' FOR UPDATE",
      [input.custodyId]
    );
    if (!item) throw new Error('寄存物品不存在或已取完');
    if (item.remaining_qty < input.consumeQty) {
      throw new Error(`取用数量超过剩余量（当前剩余 ${item.remaining_qty}${item.unit}）`);
    }

    const remainAfter = Number((item.remaining_qty - input.consumeQty).toFixed(2));
    const nextStatus = remainAfter <= 0 ? 'USED_UP' : 'STORED';

    await db.run('UPDATE custody_items SET remaining_qty = ?, status = ? WHERE id = ?', [
      remainAfter,
      nextStatus,
      item.id,
    ]);

    await db.run(
      `INSERT INTO custody_logs (custody_id, member_id, action_type, change_qty, remaining_after, booking_id, operator_name, proof_photo, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.member_id,
        input.actionType,
        input.consumeQty,
        remainAfter,
        input.bookingId || null,
        input.operatorName || '酒窖管家',
        input.proofPhoto || '',
        input.remark || `核销取用 ${input.consumeQty}${item.unit}，余 ${remainAfter}${item.unit}`,
      ]
    );

    return {
      custodyId: item.id,
      itemName: item.item_name,
      remainingAfter: remainAfter,
      unit: item.unit,
      status: nextStatus,
    };
  });
}

/**
 * 手工入库寄存（自带酒水/茶叶）
 */
export async function depositCustodyItem(input: {
  memberId: number;
  itemType: 'WINE' | 'TEA';
  itemName: string;
  vintageSpec?: string;
  cabinetLocation: string;
  initialQty: number;
  unit: string;
  photos?: string[];
  operatorName?: string;
}) {
  return withTransaction(async () => {
    const custodyNo = generateBizNo(input.itemType === 'WINE' ? 'WJ' : 'TC');
    const expireDate = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

    const res = await db.run(
      `INSERT INTO custody_items (custody_no, member_id, item_type, item_name, vintage_spec, cabinet_location, initial_qty, remaining_qty, unit, expire_date, photos)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        custodyNo,
        input.memberId,
        input.itemType,
        input.itemName,
        input.vintageSpec || '',
        input.cabinetLocation,
        input.initialQty,
        input.initialQty,
        input.unit,
        expireDate,
        JSON.stringify(input.photos || []),
      ]
    );

    await db.run(
      `INSERT INTO custody_logs (custody_id, member_id, action_type, change_qty, remaining_after, operator_name, proof_photo, remark)
       VALUES (?, ?, 'DEPOSIT', ?, ?, ?, ?, ?)`,
      [
        res.lastInsertRowid,
        input.memberId,
        input.initialQty,
        input.initialQty,
        input.operatorName || '酒窖管家',
        input.photos?.[0] || '',
        '会员自带入库寄存',
      ]
    );

    return db.get('SELECT * FROM custody_items WHERE id = ?', [res.lastInsertRowid]);
  });
}

/**
 * 雪茄温湿度巡检 / 取茄品鉴核销
 */
export async function recordCigarCareOrTake(input: {
  cigarCustodyId: number;
  logType: 'CARE_INSPECT' | 'TASTING_USE' | 'TAKEAWAY';
  takeCount?: number;
  temperature: number;
  humidity: number;
  conditionNote: string;
  careStatus?: 'AGING' | 'READY';
  operatorName?: string;
  photos?: string[];
}) {
  return withTransaction(async () => {
    const cigar = await db.get<any>('SELECT * FROM cigar_custodies WHERE id = ? FOR UPDATE', [
      input.cigarCustodyId,
    ]);
    if (!cigar) throw new Error('雪茄寄养记录不存在');

    const takeQty = input.logType === 'CARE_INSPECT' ? 0 : Math.max(1, Math.floor(input.takeCount || 1));
    if (takeQty > cigar.remaining_count) {
      throw new Error(`取茄支数超出剩余数（当前仅余 ${cigar.remaining_count} 支）`);
    }

    const remainAfter = cigar.remaining_count - takeQty;
    const nextStatus = remainAfter <= 0 ? 'FINISHED' : input.careStatus || cigar.care_status;

    await db.run(
      `UPDATE cigar_custodies
       SET remaining_count = ?, current_temp = ?, current_humidity = ?, care_status = ?
       WHERE id = ?`,
      [remainAfter, input.temperature, input.humidity, nextStatus, cigar.id]
    );

    await db.run(
      `INSERT INTO cigar_care_logs (cigar_custody_id, member_id, log_type, change_count, remaining_count, temperature, humidity, condition_note, photos, operator_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cigar.id,
        cigar.member_id,
        input.logType,
        takeQty,
        remainAfter,
        input.temperature,
        input.humidity,
        input.conditionNote,
        JSON.stringify(input.photos || []),
        input.operatorName || '雪茄侍酒师',
      ]
    );

    return db.get('SELECT * FROM cigar_custodies WHERE id = ?', [cigar.id]);
  });
}

/**
 * 记录私人雪茄品鉴手账
 */
export async function addCigarTastingNote(input: {
  memberId: number;
  cigarCustodyId?: number;
  cigarName: string;
  cutType: string;
  drawRating: number;
  flavorTags: string[];
  pairingDrink: string;
  rating: number;
  reviewContent: string;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const res = await db.run(
    `INSERT INTO cigar_tasting_notes (member_id, cigar_custody_id, cigar_name, tasting_date, cut_type, draw_rating, flavor_tags, pairing_drink, rating, review_content)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.memberId,
      input.cigarCustodyId || null,
      input.cigarName,
      today,
      input.cutType,
      input.drawRating,
      JSON.stringify(input.flavorTags || []),
      input.pairingDrink,
      input.rating,
      input.reviewContent,
    ]
  );
  return db.get('SELECT * FROM cigar_tasting_notes WHERE id = ?', [res.lastInsertRowid]);
}

/**
 * 查询30天内即将到达保管/适饮期限的存酒存茶与雪茄（到期预警）
 */
export async function getExpiringCustodyAlerts(daysAhead = 30) {
  const limitDate = new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);

  const wineTeaAlerts = await db.all<any>(
    `SELECT c.*, m.name as member_name, m.phone_obfuscated
     FROM custody_items c
     JOIN members m ON c.member_id = m.id
     WHERE c.status = 'STORED' AND c.expire_date IS NOT NULL AND c.expire_date <= ?
     ORDER BY c.expire_date ASC`,
    [limitDate]
  );

  const cigarAlerts = await db.all<any>(
    `SELECT cg.*, m.name as member_name, m.phone_obfuscated
     FROM cigar_custodies cg
     JOIN members m ON cg.member_id = m.id
     WHERE cg.care_status IN ('AGING', 'READY') AND cg.expire_date IS NOT NULL AND cg.expire_date <= ?
     ORDER BY cg.expire_date ASC`,
    [limitDate]
  );

  return { wineTeaAlerts, cigarAlerts };
}
