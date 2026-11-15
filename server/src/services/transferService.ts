import { db, withTransaction } from '../db/database';
import { generateBizNo, verifyPayPassword } from '../utils/security';
import { hashRealPhone } from '../utils/phoneCipher';
import { dispatchSmsSecurely } from '../utils/smsGateway';

export interface TransferAssetInput {
  senderId: number;
  receiverIdentifier: string; // 可传入受赠人真实手机号、混淆手机号或VIP卡号
  assetType: 'BALANCE' | 'WINE_TEA' | 'CIGAR';
  sourceAssetId?: number;
  amountOrQty: number;
  greetingMessage?: string;
  payPassword: string; // 强制校验本人6位独立支付密码
}

/**
 * 通过手机号（真实或混淆）或会员卡号精准查找受赠人
 */
function resolveReceiverMember(identifier: string): any {
  const clean = identifier.trim();
  if (/^1\d{10}$/.test(clean)) {
    const hash = hashRealPhone(clean);
    const byReal = db.prepare('SELECT * FROM members WHERE phone_hash = ?').get(hash) as any;
    if (byReal) return byReal;
    const byObf = db.prepare('SELECT * FROM members WHERE phone_obfuscated = ?').get(clean) as any;
    if (byObf) return byObf;
  }
  const byNo = db.prepare('SELECT * FROM members WHERE member_no = ?').get(clean) as any;
  return byNo;
}

/**
 * 会员资产全能转赠（储值本金余额、存酒/存茶、寄养雪茄）
 */
export function transferAssetToMember(input: TransferAssetInput) {
  return withTransaction(() => {
    if (input.amountOrQty <= 0) throw new Error('转赠数量或金额必须大于 0');

    const sender = db.prepare('SELECT * FROM members WHERE id = ?').get(input.senderId) as any;
    if (!sender) throw new Error('转赠人账户不存在');

    // 验证本人6位独立支付密码
    if (sender.pay_pwd_fail_count >= 5) {
      throw new Error('支付密码连续错误已锁定，请联系管家重置');
    }
    const pwdOk = verifyPayPassword(input.payPassword, sender.pay_password_hash, sender.pay_password_salt);
    if (!pwdOk) {
      db.prepare('UPDATE members SET pay_pwd_fail_count = pay_pwd_fail_count + 1 WHERE id = ?').run(sender.id);
      throw new Error('支付密码验证失败，无法执行资产转赠');
    }
    db.prepare('UPDATE members SET pay_pwd_fail_count = 0 WHERE id = ?').run(sender.id);

    const receiver = resolveReceiverMember(input.receiverIdentifier);
    if (!receiver) {
      throw new Error('未找到对应的受赠会员，请核对对方手机号或会员卡号');
    }
    if (receiver.id === sender.id) {
      throw new Error('不可向本人账户发起资产转赠');
    }

    const transferNo = generateBizNo('TRF');
    let newAssetId: number | null = null;
    let assetSummary = '';

    if (input.assetType === 'BALANCE') {
      // 1. 储值本金余额转赠
      if (sender.balance_principal < input.amountOrQty) {
        throw new Error(`可转赠本金余额不足（当前本金 ¥${sender.balance_principal}）`);
      }
      const senderPrincipalAfter = Number((sender.balance_principal - input.amountOrQty).toFixed(2));
      const receiverPrincipalAfter = Number((receiver.balance_principal + input.amountOrQty).toFixed(2));

      db.prepare('UPDATE members SET balance_principal = ? WHERE id = ?').run(senderPrincipalAfter, sender.id);
      db.prepare('UPDATE members SET balance_principal = ? WHERE id = ?').run(receiverPrincipalAfter, receiver.id);

      assetSummary = `储值余额 ¥${input.amountOrQty}`;

      const tRes = db
        .prepare(
          `INSERT INTO asset_transfers (transfer_no, sender_id, receiver_id, asset_type, transfer_value, asset_summary, greeting_message)
           VALUES (?, ?, ?, 'BALANCE', ?, ?, ?)`
        )
        .run(
          transferNo,
          sender.id,
          receiver.id,
          input.amountOrQty,
          assetSummary,
          input.greetingMessage || '尊享礼遇，谨致雅意'
        );

      db.prepare(
        `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, related_transfer_id, payment_channel, operator_name, remark)
         VALUES (?, 'TRANSFER_OUT', ?, 0, ?, ?, 'INTERNAL', ?, ?)`
      ).run(
        sender.id,
        -input.amountOrQty,
        senderPrincipalAfter + sender.balance_bonus,
        tRes.lastInsertRowid,
        sender.name,
        `转赠余额给「${receiver.name}」(${transferNo})`
      );

      db.prepare(
        `INSERT INTO wallet_logs (member_id, type, principal_change, bonus_change, balance_after, related_transfer_id, payment_channel, operator_name, remark)
         VALUES (?, 'TRANSFER_IN', ?, 0, ?, ?, 'INTERNAL', ?, ?)`
      ).run(
        receiver.id,
        input.amountOrQty,
        receiverPrincipalAfter + receiver.balance_bonus,
        tRes.lastInsertRowid,
        sender.name,
        `收到「${sender.name}」转赠储值余额：${input.greetingMessage || ''}`
      );
    } else if (input.assetType === 'WINE_TEA') {
      // 2. 存酒/存茶过户转赠
      if (!input.sourceAssetId) throw new Error('请选择要转赠的存酒或存茶寄存项');
      const custody = db
        .prepare("SELECT * FROM custody_items WHERE id = ? AND member_id = ? AND status = 'STORED'")
        .get(input.sourceAssetId, sender.id) as any;
      if (!custody) throw new Error('该寄存酒茶不存在或当前状态不可转赠');
      if (custody.remaining_qty < input.amountOrQty) {
        throw new Error(`转赠数量超过当前余量（当前仅余 ${custody.remaining_qty}${custody.unit}）`);
      }

      const senderRemain = Number((custody.remaining_qty - input.amountOrQty).toFixed(2));
      const newSenderStatus = senderRemain <= 0 ? 'TRANSFERRED' : 'STORED';
      db.prepare('UPDATE custody_items SET remaining_qty = ?, status = ? WHERE id = ?').run(
        senderRemain,
        newSenderStatus,
        custody.id
      );

      const newCustodyNo = generateBizNo(custody.item_type === 'WINE' ? 'WJ' : 'TC');
      const ins = db
        .prepare(
          `INSERT INTO custody_items (custody_no, member_id, order_item_id, item_type, item_name, vintage_spec, cabinet_location, initial_qty, remaining_qty, unit, expire_date, photos, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'STORED')`
        )
        .run(
          newCustodyNo,
          receiver.id,
          custody.order_item_id,
          custody.item_type,
          custody.item_name,
          custody.vintage_spec,
          custody.cabinet_location,
          input.amountOrQty,
          input.amountOrQty,
          custody.unit,
          custody.expire_date,
          custody.photos
        );
      newAssetId = Number(ins.lastInsertRowid);
      assetSummary = `${custody.item_name} (${input.amountOrQty}${custody.unit})`;

      db.prepare(
        `INSERT INTO custody_logs (custody_id, member_id, action_type, change_qty, remaining_after, operator_name, remark)
         VALUES (?, ?, 'TRANSFER_OUT', ?, ?, ?, ?)`
      ).run(custody.id, sender.id, input.amountOrQty, senderRemain, sender.name, `转赠过户给「${receiver.name}」`);

      db.prepare(
        `INSERT INTO custody_logs (custody_id, member_id, action_type, change_qty, remaining_after, operator_name, remark)
         VALUES (?, ?, 'TRANSFER_IN', ?, ?, ?, ?)`
      ).run(newAssetId, receiver.id, input.amountOrQty, input.amountOrQty, sender.name, `获「${sender.name}」礼赠过户：${input.greetingMessage || ''}`);

      db.prepare(
        `INSERT INTO asset_transfers (transfer_no, sender_id, receiver_id, asset_type, source_asset_id, new_asset_id, transfer_value, asset_summary, greeting_message)
         VALUES (?, ?, ?, 'WINE_TEA', ?, ?, ?, ?, ?)`
      ).run(
        transferNo,
        sender.id,
        receiver.id,
        custody.id,
        newAssetId,
        input.amountOrQty,
        assetSummary,
        input.greetingMessage || '名酿佳茗，敬呈品鉴'
      );
    } else if (input.assetType === 'CIGAR') {
      // 3. 寄养雪茄过户转赠（支持指定支数拆分并延续醇化天数）
      if (!input.sourceAssetId) throw new Error('请选择要转赠的寄养雪茄');
      const transferSticks = Math.floor(input.amountOrQty);
      if (transferSticks <= 0) throw new Error('转赠雪茄支数必须为正整数');

      const cigar = db
        .prepare("SELECT * FROM cigar_custodies WHERE id = ? AND member_id = ? AND care_status IN ('AGING', 'READY')")
        .get(input.sourceAssetId, sender.id) as any;
      if (!cigar) throw new Error('该寄养雪茄不存在或已取完');
      if (cigar.remaining_count < transferSticks) {
        throw new Error(`转赠支数超过当前剩余支数（当前余 ${cigar.remaining_count} 支）`);
      }

      const senderRemain = cigar.remaining_count - transferSticks;
      const senderNextStatus = senderRemain <= 0 ? 'TRANSFERRED' : cigar.care_status;
      db.prepare('UPDATE cigar_custodies SET remaining_count = ?, care_status = ? WHERE id = ?').run(
        senderRemain,
        senderNextStatus,
        cigar.id
      );

      const newCigarNo = generateBizNo('CG');
      const newSlot = senderRemain === 0 ? cigar.slot_no : `${cigar.slot_no}-T`;
      const ins = db
        .prepare(
          `INSERT INTO cigar_custodies (custody_no, member_id, order_item_id, cigar_name, brand, vitola_spec, humidor_code, slot_no, initial_count, remaining_count, checkin_date, current_temp, current_humidity, expire_date, care_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          newCigarNo,
          receiver.id,
          cigar.order_item_id,
          cigar.cigar_name,
          cigar.brand,
          cigar.vitola_spec,
          cigar.humidor_code,
          newSlot,
          transferSticks,
          transferSticks,
          cigar.checkin_date, // 完整延续原始醇化起始日期！
          cigar.current_temp,
          cigar.current_humidity,
          cigar.expire_date,
          cigar.care_status
        );
      newAssetId = Number(ins.lastInsertRowid);
      assetSummary = `${cigar.cigar_name} (${transferSticks}支)`;

      db.prepare(
        `INSERT INTO cigar_care_logs (cigar_custody_id, member_id, log_type, change_count, remaining_count, temperature, humidity, condition_note, operator_name)
         VALUES (?, ?, 'TRANSFER_OUT', ?, ?, ?, ?, ?, ?)`
      ).run(
        cigar.id,
        sender.id,
        transferSticks,
        senderRemain,
        cigar.current_temp,
        cigar.current_humidity,
        `转赠 ${transferSticks} 支雪茄给「${receiver.name}」`,
        sender.name
      );

      db.prepare(
        `INSERT INTO cigar_care_logs (cigar_custody_id, member_id, log_type, change_count, remaining_count, temperature, humidity, condition_note, operator_name)
         VALUES (?, ?, 'TRANSFER_IN', ?, ?, ?, ?, ?, ?)`
      ).run(
        newAssetId,
        receiver.id,
        transferSticks,
        transferSticks,
        cigar.current_temp,
        cigar.current_humidity,
        `获「${sender.name}」转赠醇化雪茄 ${transferSticks} 支，已保留原醇化天数`,
        sender.name
      );

      db.prepare(
        `INSERT INTO asset_transfers (transfer_no, sender_id, receiver_id, asset_type, source_asset_id, new_asset_id, transfer_value, asset_summary, greeting_message)
         VALUES (?, ?, ?, 'CIGAR', ?, ?, ?, ?, ?)`
      ).run(
        transferNo,
        sender.id,
        receiver.id,
        cigar.id,
        newAssetId,
        transferSticks,
        assetSummary,
        input.greetingMessage || '雪茄醇香，敬赠知音'
      );
    }

    // 底层瞬态还原受赠人手机发送受赠提醒短信
    const receiverSms = dispatchSmsSecurely(receiver.phone_obfuscated, 'SMS_ASSET_RECEIVED', {
      sender: sender.name,
      assetSummary,
    });

    return {
      transferNo,
      assetType: input.assetType,
      assetSummary,
      senderName: sender.name,
      receiverName: receiver.name,
      newAssetId,
      smsNotice: receiverSms,
    };
  });
}
