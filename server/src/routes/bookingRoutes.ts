import { Router } from 'express';
import { db } from '../db/database';
import {
  cancelBooking,
  createBooking,
  createVenue,
  deleteVenue,
  getVenueAvailability,
  joinWaitlist,
  listAllVenues,
  updateVenue,
} from '../services/bookingService';
import {
  asyncRoute,
  requireAuth,
  requireMemberOrStaffPermission,
  requireStaffPermission,
} from '../middleware/authMiddleware';

export const bookingRouter = Router();

function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 获取场地列表与某日实时可用排期
bookingRouter.get(
  '/availability',
  asyncRoute(async (req, res) => {
    try {
      const date =
        String(req.query.date || '') ||
        formatLocalDate(new Date(Date.now() + 86400000));
      res.json(await getVenueAvailability(date));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 后台管理：房间/包厢列表与增删改
bookingRouter.get(
  '/venues',
  requireStaffPermission('bookings', 'settings', 'pos', 'dashboard'),
  asyncRoute(async (_req, res) => {
    res.json(await listAllVenues());
  })
);

bookingRouter.post(
  '/venues',
  requireStaffPermission('bookings', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const created = await createVenue(req.body);
      res.json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

bookingRouter.put(
  '/venues/:id',
  requireStaffPermission('bookings', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const updated = await updateVenue(Number(req.params.id), req.body);
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

bookingRouter.delete(
  '/venues/:id',
  requireStaffPermission('bookings', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const result = await deleteVenue(Number(req.params.id));
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 会员端查询本人的有效预订、候补状态与候补推送通知
bookingRouter.get(
  '/my',
  requireAuth,
  asyncRoute(async (req, res) => {
    if (!req.authUser || req.authUser.role !== 'MEMBER') {
      return res.status(403).json({ error: '仅限会员查看个人预订与候补' });
    }
    const memberId = req.authUser.id;
    const bookings = await db.all<any>(
      `SELECT b.*, v.name as venue_name
       FROM bookings b
       JOIN venues v ON b.venue_id = v.id
       WHERE b.member_id = ?
       ORDER BY b.booking_date DESC, b.id DESC LIMIT 20`,
      [memberId]
    );

    const waitlists = await db.all<any>(
      'SELECT * FROM booking_waitlists WHERE member_id = ? ORDER BY id DESC LIMIT 20',
      [memberId]
    );

    const notifications = await db.all<any>(
      `SELECT * FROM system_notifications
       WHERE target_role = 'MEMBER' AND target_member_id = ?
       ORDER BY id DESC LIMIT 20`,
      [memberId]
    );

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
  })
);

// 后台推送通知查询与已读标记
bookingRouter.get(
  '/notifications',
  requireStaffPermission('bookings', 'dashboard', 'pos'),
  asyncRoute(async (_req, res) => {
    const list = await db.all<any>(
      `SELECT * FROM system_notifications
       WHERE target_role = 'STAFF'
       ORDER BY id DESC LIMIT 40`
    );
    const unreadCount = list.filter((x) => x.is_read === 0).length;
    res.json({ unreadCount, items: list });
  })
);

bookingRouter.post(
  '/notifications/read-all',
  requireStaffPermission('bookings', 'dashboard', 'pos'),
  asyncRoute(async (_req, res) => {
    await db.run("UPDATE system_notifications SET is_read = 1 WHERE target_role = 'STAFF' AND is_read = 0");
    res.json({ success: true });
  })
);

bookingRouter.post(
  '/notifications/:id/read',
  requireStaffPermission('bookings', 'dashboard', 'pos'),
  asyncRoute(async (req, res) => {
    await db.run("UPDATE system_notifications SET is_read = 1 WHERE id = ? AND target_role = 'STAFF'", [
      Number(req.params.id),
    ]);
    res.json({ success: true });
  })
);

// 短信网关派发审计回执（仅存脱敏/混淆号）
bookingRouter.get(
  '/sms-logs',
  requireStaffPermission('bookings', 'dashboard', 'settings', 'members'),
  asyncRoute(async (_req, res) => {
    const logs = await db.all('SELECT * FROM sms_logs ORDER BY id DESC LIMIT 50');
    res.json(logs);
  })
);

// 获取预订列表
bookingRouter.get(
  '/',
  requireStaffPermission('bookings', 'dashboard', 'pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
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
    const rows = await db.all<any>(sql, params);

    res.json(
      rows.map((r) => ({
        ...r,
        dietaryTags: JSON.parse(r.dietary_tags || '[]'),
        prePrepareItems: JSON.parse(r.pre_prepare_items || '[]'),
      }))
    );
  })
);

// 提交预订
bookingRouter.post(
  '/',
  requireMemberOrStaffPermission('bookings', 'pos'),
  asyncRoute(async (req, res) => {
    try {
      const payload = { ...req.body };
      if (req.authUser?.role === 'MEMBER') {
        payload.memberId = req.authUser.id;
      }
      const result = await createBooking(payload);
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 取消预订
bookingRouter.post(
  '/:id/cancel',
  requireMemberOrStaffPermission('bookings', 'pos'),
  asyncRoute(async (req, res) => {
    try {
      const bookingId = Number(req.params.id);
      if (req.authUser?.role === 'MEMBER') {
        const b = await db.get<any>('SELECT member_id FROM bookings WHERE id = ?', [bookingId]);
        if (!b || b.member_id !== req.authUser.id) {
          return res.status(403).json({ error: '仅限取消本人预订记录' });
        }
      }
      const forfeit = req.body?.forfeitOnLateCancel !== false;
      res.json(await cancelBooking(bookingId, forfeit));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 餐饮满座候补排队
bookingRouter.post(
  '/waitlist',
  requireMemberOrStaffPermission('bookings', 'pos'),
  asyncRoute(async (req, res) => {
    try {
      const payload = { ...req.body };
      if (req.authUser?.role === 'MEMBER') {
        payload.memberId = req.authUser.id;
      }
      res.json(await joinWaitlist(payload));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

bookingRouter.post(
  '/waitlist/:id/cancel',
  requireMemberOrStaffPermission('bookings', 'pos'),
  asyncRoute(async (req, res) => {
    try {
      const wid = Number(req.params.id);
      const row = await db.get<any>('SELECT * FROM booking_waitlists WHERE id = ?', [wid]);
      if (!row) return res.status(404).json({ error: '候补记录不存在' });
      if (req.authUser?.role === 'MEMBER' && row.member_id !== req.authUser.id) {
        return res.status(403).json({ error: '仅限取消本人候补排队' });
      }
      await db.run("UPDATE booking_waitlists SET status = 'CANCELLED' WHERE id = ?", [wid]);
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

bookingRouter.get(
  '/waitlist',
  requireStaffPermission('bookings', 'dashboard'),
  asyncRoute(async (_req, res) => {
    const rows = await db.all<any>(
      `SELECT w.*, m.name as member_name, m.phone_obfuscated
       FROM booking_waitlists w
       JOIN members m ON w.member_id = m.id
       ORDER BY w.id DESC LIMIT 50`
    );
    res.json(
      rows.map((r) => ({
        ...r,
        dietaryTags: JSON.parse(r.dietary_tags || '[]'),
      }))
    );
  })
);
