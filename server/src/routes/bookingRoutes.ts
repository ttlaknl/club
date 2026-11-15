import { Router } from 'express';
import { db } from '../db/database';
import {
  cancelBooking,
  createBooking,
  getVenueAvailability,
  joinWaitlist,
} from '../services/bookingService';
import { requireMemberOrStaffPermission, requireStaffPermission } from '../middleware/authMiddleware';

export const bookingRouter = Router();

// 获取场地列表与某日实时可用排期
bookingRouter.get('/availability', (req, res) => {
  try {
    const date =
      String(req.query.date || '') ||
      new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    res.json(getVenueAvailability(date));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 获取预订列表（含饮食禁忌警示，仅限后台授权岗位）
bookingRouter.get('/', requireStaffPermission('bookings', 'dashboard', 'pos'), (req, res) => {
  const dateFilter = req.query.date ? String(req.query.date) : null;
  const sql = `
    SELECT b.*, m.name as member_name, m.member_no, m.phone_obfuscated, m.level as member_level, v.name as venue_name
    FROM bookings b
    JOIN members m ON b.member_id = m.id
    JOIN venues v ON b.venue_id = v.id
  `;
  const rows = (dateFilter
    ? db.prepare(`${sql} WHERE b.booking_date = ? ORDER BY b.id DESC`).all(dateFilter)
    : db.prepare(`${sql} ORDER BY b.booking_date DESC, b.id DESC LIMIT 60`).all()) as any[];

  res.json(
    rows.map((r) => ({
      ...r,
      dietaryTags: JSON.parse(r.dietary_tags || '[]'),
      prePrepareItems: JSON.parse(r.pre_prepare_items || '[]'),
    }))
  );
});

// 提交预订（强制：餐饮1桌提前1天+餐麻互斥+饮食禁忌+定金冻结）
bookingRouter.post('/', requireMemberOrStaffPermission('bookings', 'pos'), (req, res) => {
  try {
    const payload = { ...req.body };
    if (req.authUser?.role === 'MEMBER') {
      payload.memberId = req.authUser.id;
    }
    const result = createBooking(payload);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 取消预订（含退定金/违约扣款 + 候补通知）
bookingRouter.post('/:id/cancel', requireMemberOrStaffPermission('bookings', 'pos'), (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    if (req.authUser?.role === 'MEMBER') {
      const b = db.prepare('SELECT member_id FROM bookings WHERE id = ?').get(bookingId) as any;
      if (!b || b.member_id !== req.authUser.id) {
        return res.status(403).json({ error: '仅限取消本人预订记录' });
      }
    }
    const forfeit = req.body?.forfeitOnLateCancel !== false;
    res.json(cancelBooking(bookingId, forfeit));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 餐饮满座候补排队
bookingRouter.post('/waitlist', requireMemberOrStaffPermission('bookings', 'pos'), (req, res) => {
  try {
    const payload = { ...req.body };
    if (req.authUser?.role === 'MEMBER') {
      payload.memberId = req.authUser.id;
    }
    res.json(joinWaitlist(payload));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

bookingRouter.get('/waitlist', requireStaffPermission('bookings', 'dashboard'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT w.*, m.name as member_name, m.phone_obfuscated
       FROM booking_waitlists w
       JOIN members m ON w.member_id = m.id
       ORDER BY w.id DESC LIMIT 50`
    )
    .all() as any[];
  res.json(
    rows.map((r) => ({
      ...r,
      dietaryTags: JSON.parse(r.dietary_tags || '[]'),
    }))
  );
});
