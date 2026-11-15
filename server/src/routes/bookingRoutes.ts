import { Router } from 'express';
import { db } from '../db/database';
import {
  cancelBooking,
  createBooking,
  getVenueAvailability,
  joinWaitlist,
} from '../services/bookingService';
import {
  requireAuth,
  requireMemberOrStaffPermission,
  requireStaffPermission,
} from '../middleware/authMiddleware';

export const bookingRouter = Router();

function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 获取场地列表与某日实时可用排期
bookingRouter.get('/availability', (req, res) => {
  try {
    const date =
      String(req.query.date || '') ||
      formatLocalDate(new Date(Date.now() + 86400000));
    res.json(getVenueAvailability(date));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 会员端查询本人的有效预订、候补状态与候补推送通知
bookingRouter.get('/my', requireAuth, (req, res) => {
  if (!req.authUser || req.authUser.role !== 'MEMBER') {
    return res.status(403).json({ error: '仅限会员查看个人预订与候补' });
  }
  const memberId = req.authUser.id;
  const bookings = db
    .prepare(
      `SELECT b.*, v.name as venue_name
       FROM bookings b
       JOIN venues v ON b.venue_id = v.id
       WHERE b.member_id = ?
       ORDER BY b.booking_date DESC, b.id DESC LIMIT 20`
    )
    .all(memberId) as any[];

  const waitlists = db
    .prepare('SELECT * FROM booking_waitlists WHERE member_id = ? ORDER BY id DESC LIMIT 20')
    .all(memberId) as any[];

  const notifications = db
    .prepare(
      `SELECT * FROM system_notifications
       WHERE target_role = 'MEMBER' AND target_member_id = ?
       ORDER BY id DESC LIMIT 20`
    )
    .all(memberId);

  res.json({
    bookings: bookings.map((b) => ({
      ...b,
      dietaryTags: JSON.parse(b.dietary_tags || '[]'),
      prePrepareItems: JSON.parse(b.pre_prepare_items || '[]'),
    })),
    waitlists: waitlists.map((w) => ({
      ...w,
      dietaryTags: JSON.parse(w.dietary_tags || '[]'),
    })),
    notifications,
  });
});

// 后台推送通知查询与已读标记（预订提醒、后厨忌口、候补释放）
bookingRouter.get('/notifications', requireStaffPermission('bookings', 'dashboard', 'pos'), (_req, res) => {
  const list = db
    .prepare(
      `SELECT * FROM system_notifications
       WHERE target_role = 'STAFF'
       ORDER BY id DESC LIMIT 40`
    )
    .all() as any[];
  const unreadCount = list.filter((x) => x.is_read === 0).length;
  res.json({ unreadCount, items: list });
});

bookingRouter.post('/notifications/read-all', requireStaffPermission('bookings', 'dashboard', 'pos'), (_req, res) => {
  db.prepare("UPDATE system_notifications SET is_read = 1 WHERE target_role = 'STAFF' AND is_read = 0").run();
  res.json({ success: true });
});

bookingRouter.post('/notifications/:id/read', requireStaffPermission('bookings', 'dashboard', 'pos'), (req, res) => {
  db.prepare("UPDATE system_notifications SET is_read = 1 WHERE id = ? AND target_role = 'STAFF'").run(
    Number(req.params.id)
  );
  res.json({ success: true });
});

// 短信网关派发审计回执（仅存脱敏/混淆号）
bookingRouter.get('/sms-logs', requireStaffPermission('bookings', 'dashboard', 'settings', 'members'), (_req, res) => {
  const logs = db.prepare('SELECT * FROM sms_logs ORDER BY id DESC LIMIT 50').all();
  res.json(logs);
});

// 获取预订列表（含饮食禁忌警示，仅限后台授权岗位）
bookingRouter.get('/', requireStaffPermission('bookings', 'dashboard', 'pos', 'mobile_pos'), (req, res) => {
  const dateFilter = req.query.date ? String(req.query.date) : null;
  const memberId = req.query.memberId ? Number(req.query.memberId) : null;
  const status = req.query.status ? String(req.query.status) : null;

  const conds: string[] = [];
  const params: any[] = [];
  if (dateFilter) {
    conds.push('b.booking_date = ?');
    params.push(dateFilter);
  }
  if (memberId) {
    conds.push('b.member_id = ?');
    params.push(memberId);
  }
  if (status) {
    conds.push('b.status = ?');
    params.push(status);
  }

  const whereClause = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const sql = `
    SELECT b.*, m.name as member_name, m.member_no, m.phone_obfuscated, m.level as member_level, v.name as venue_name
    FROM bookings b
    JOIN members m ON b.member_id = m.id
    JOIN venues v ON b.venue_id = v.id
    ${whereClause}
    ORDER BY b.booking_date DESC, b.id DESC LIMIT 60
  `;
  const rows = db.prepare(sql).all(...params) as any[];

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

bookingRouter.post('/waitlist/:id/cancel', requireMemberOrStaffPermission('bookings', 'pos'), (req, res) => {
  try {
    const wid = Number(req.params.id);
    const row = db.prepare('SELECT * FROM booking_waitlists WHERE id = ?').get(wid) as any;
    if (!row) return res.status(404).json({ error: '候补记录不存在' });
    if (req.authUser?.role === 'MEMBER' && row.member_id !== req.authUser.id) {
      return res.status(403).json({ error: '仅限取消本人候补排队' });
    }
    db.prepare("UPDATE booking_waitlists SET status = 'CANCELLED' WHERE id = ?").run(wid);
    res.json({ success: true });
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
