import { Router } from 'express';
import { db } from '../db/database';
import {
  addCigarTastingNote,
  depositCustodyItem,
  getExpiringCustodyAlerts,
  recordCigarCareOrTake,
  takeCustodyItem,
} from '../services/custodyService';
import { requireMemberOrStaffPermission, requireStaffPermission } from '../middleware/authMiddleware';

export const custodyRouter = Router();

// 存酒/存茶列表
custodyRouter.get('/wine-tea', requireStaffPermission('custody', 'inventory', 'dashboard', 'members'), (req, res) => {
  const memberId = req.query.memberId ? Number(req.query.memberId) : null;
  const sql = `
    SELECT c.*, m.name as member_name, m.member_no, m.phone_obfuscated
    FROM custody_items c
    JOIN members m ON c.member_id = m.id
  `;
  const rows = memberId
    ? db.prepare(`${sql} WHERE c.member_id = ? ORDER BY c.id DESC`).all(memberId)
    : db.prepare(`${sql} ORDER BY c.id DESC`).all();
  res.json(rows);
});

// 存酒/存茶取用核销（含液面实拍图记录）
custodyRouter.post('/wine-tea/:id/take', requireStaffPermission('custody', 'inventory'), (req, res) => {
  try {
    res.json(
      takeCustodyItem({
        custodyId: Number(req.params.id),
        ...req.body,
        operatorName: req.body?.operatorName || req.authUser?.name || '值班管家',
      })
    );
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 手工入库寄存（会员自带酒茶）
custodyRouter.post('/wine-tea/deposit', requireStaffPermission('custody', 'inventory'), (req, res) => {
  try {
    res.json(
      depositCustodyItem({
        ...req.body,
        operatorName: req.body?.operatorName || req.authUser?.name || '值班管家',
      })
    );
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 获取存酒存茶操作日志
custodyRouter.get('/wine-tea/:id/logs', requireStaffPermission('custody', 'inventory', 'members'), (req, res) => {
  const rows = db
    .prepare('SELECT * FROM custody_logs WHERE custody_id = ? ORDER BY id DESC')
    .all(Number(req.params.id));
  res.json(rows);
});

// 雪茄寄养仓位列表（含已醇化天数）
custodyRouter.get('/cigars', requireStaffPermission('custody', 'inventory', 'dashboard', 'members'), (req, res) => {
  const memberId = req.query.memberId ? Number(req.query.memberId) : null;
  const sql = `
    SELECT cg.*, m.name as member_name, m.member_no, m.phone_obfuscated
    FROM cigar_custodies cg
    JOIN members m ON cg.member_id = m.id
  `;
  const rows = (memberId
    ? db.prepare(`${sql} WHERE cg.member_id = ? ORDER BY cg.id DESC`).all(memberId)
    : db.prepare(`${sql} ORDER BY cg.id DESC`).all()) as any[];

  res.json(
    rows.map((c) => ({
      ...c,
      agedDays: Math.max(0, Math.floor((Date.now() - new Date(c.checkin_date).getTime()) / 86400000)),
    }))
  );
});

// 雪茄养护巡检 / 取茄核销
custodyRouter.post('/cigars/:id/care-or-take', requireStaffPermission('custody', 'inventory'), (req, res) => {
  try {
    res.json(
      recordCigarCareOrTake({
        cigarCustodyId: Number(req.params.id),
        ...req.body,
        operatorName: req.body?.operatorName || req.authUser?.name || '雪茄侍酒师',
      })
    );
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 获取雪茄养护详情日志
custodyRouter.get('/cigars/:id/logs', requireStaffPermission('custody', 'inventory', 'members'), (req, res) => {
  const rows = db
    .prepare('SELECT * FROM cigar_care_logs WHERE cigar_custody_id = ? ORDER BY id DESC')
    .all(Number(req.params.id));
  res.json(rows);
});

// 雪茄品鉴手账
custodyRouter.get('/tasting-notes', requireMemberOrStaffPermission('custody', 'members'), (req, res) => {
  let memberId = req.query.memberId ? Number(req.query.memberId) : null;
  if (req.authUser?.role === 'MEMBER') {
    memberId = req.authUser.id;
  }
  const sql = `
    SELECT tn.*, m.name as member_name
    FROM cigar_tasting_notes tn
    JOIN members m ON tn.member_id = m.id
  `;
  const rows = (memberId
    ? db.prepare(`${sql} WHERE tn.member_id = ? ORDER BY tn.id DESC`).all(memberId)
    : db.prepare(`${sql} ORDER BY tn.id DESC`).all()) as any[];

  res.json(rows.map((r) => ({ ...r, flavorTags: JSON.parse(r.flavor_tags || '[]') })));
});

custodyRouter.post('/tasting-notes', requireMemberOrStaffPermission('custody'), (req, res) => {
  try {
    const payload = { ...req.body };
    if (req.authUser?.role === 'MEMBER') {
      payload.memberId = req.authUser.id;
    }
    res.json(addCigarTastingNote(payload));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 到期与适饮期预警查询
custodyRouter.get('/alerts', requireStaffPermission('custody', 'inventory', 'dashboard'), (req, res) => {
  const days = Number(req.query.days || 30);
  res.json(getExpiringCustodyAlerts(days));
});
