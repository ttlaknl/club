import crypto from 'node:crypto';
import { Router } from 'express';
import { db, withTransaction } from '../db/database';
import { hashRealPhone, isValidPhone, obfuscatePhone, restorePhone } from '../utils/phoneCipher';
import { generateBizNo, hashPayPassword, signAuthToken } from '../utils/security';
import { grantNewMemberCampaignReward, rechargeMember, settleMemberCreditTab } from '../services/orderService';
import { getAdminFullReferralTree } from '../services/referralService';
import { generateBossDailyBriefing, getDashboardSummary } from '../services/reportService';
import { sanitizeMemberForClient } from './memberRoutes';
import { requireStaffPermission } from '../middleware/authMiddleware';

export const adminRouter = Router();

function hashStaffPwd(pwd: string): string {
  return crypto.createHash('sha256').update(`STAFF_SALT:${pwd}`).digest('hex');
}

/**
 * 员工/店长/财务/采购/收银/客户经理/董事长登录（返回角色对应模块权限矩阵）
 */
adminRouter.post('/login', (req, res) => {
  const { username, password } = req.body;
  const staff = db
    .prepare('SELECT * FROM staff_users WHERE username = ? AND is_active = 1')
    .get(String(username || '').trim()) as any;

  if (!staff || staff.password_hash !== hashStaffPwd(String(password || ''))) {
    return res.status(401).json({ error: '登录账号或密码不正确' });
  }

  const roleRow = db
    .prepare('SELECT * FROM role_configs WHERE role_code = ?')
    .get(staff.role) as any;

  const permissions: string[] = roleRow
    ? JSON.parse(roleRow.permissions || '[]')
    : ['dashboard', 'bookings', 'pos', 'mobile_pos', 'custody', 'members', 'campaigns', 'inventory', 'settings'];

  const token = signAuthToken({
    role: staff.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'STAFF',
    id: staff.id,
    name: staff.name,
    staffRole: staff.role,
    permissions,
  });

  res.json({
    token,
    staff: {
      id: staff.id,
      username: staff.username,
      name: staff.name,
      role: staff.role,
      roleName: roleRow?.role_name || staff.role,
      permissions,
    },
  });
});

/**
 * 获取当前已登录后台员工的身份与实时权限矩阵
 */
adminRouter.get('/me', requireStaffPermission(), (req, res) => {
  const staff = db
    .prepare('SELECT id, username, name, role, is_active FROM staff_users WHERE id = ?')
    .get(req.authUser!.id) as any;
  if (!staff || !staff.is_active) {
    return res.status(401).json({ error: '账号不存在或已被停用' });
  }
  const roleRow = db.prepare('SELECT * FROM role_configs WHERE role_code = ?').get(staff.role) as any;
  const permissions: string[] = roleRow
    ? JSON.parse(roleRow.permissions || '[]')
    : ['dashboard', 'bookings', 'pos', 'mobile_pos', 'custody', 'members', 'campaigns', 'inventory', 'settings'];

  res.json({
    id: staff.id,
    username: staff.username,
    name: staff.name,
    role: staff.role,
    roleName: roleRow?.role_name || staff.role,
    permissions,
  });
});

/**
 * 员工修改本人登录密码
 */
adminRouter.put('/me/password', requireStaffPermission(), (req, res) => {
  const { oldPassword, newPassword } = req.body;
  if (!newPassword || String(newPassword).trim().length < 6) {
    return res.status(400).json({ error: '新密码长度不能少于6位' });
  }
  const staff = db.prepare('SELECT * FROM staff_users WHERE id = ?').get(req.authUser!.id) as any;
  if (!staff || staff.password_hash !== hashStaffPwd(String(oldPassword || ''))) {
    return res.status(400).json({ error: '原登录密码验证不正确' });
  }
  db.prepare('UPDATE staff_users SET password_hash = ? WHERE id = ?').run(
    hashStaffPwd(String(newPassword).trim()),
    staff.id
  );
  res.json({ success: true, message: '登录密码已更新' });
});

/**
 * 运营驾驶舱看板
 */
adminRouter.get('/dashboard', requireStaffPermission('dashboard'), (_req, res) => {
  res.json(getDashboardSummary());
});

/**
 * 老板每日经营简报
 */
adminRouter.get('/boss-briefing', requireStaffPermission('dashboard'), (req, res) => {
  const date = req.query.date ? String(req.query.date) : undefined;
  res.json(generateBossDailyBriefing(date));
});

/**
 * 会员列表（默认仅返回加密转换后的馆内识别号，绝不下发明文手机号）
 */
adminRouter.get(
  '/members',
  requireStaffPermission('members', 'pos', 'mobile_pos', 'bookings', 'custody', 'dashboard'),
  (req, res) => {
    const q = String(req.query.q || '').trim();
    let rows: any[];

    if (!q) {
      rows = db.prepare('SELECT * FROM members ORDER BY id ASC').all() as any[];
    } else if (isValidPhone(q)) {
      const hash = hashRealPhone(q);
      rows = db
        .prepare('SELECT * FROM members WHERE phone_hash = ? OR phone_obfuscated = ?')
        .all(hash, q) as any[];
    } else if (/^\d{3}$/.test(q)) {
      rows = db.prepare('SELECT * FROM members WHERE phone_last3 = ?').all(q) as any[];
    } else {
      rows = db
        .prepare('SELECT * FROM members WHERE name LIKE ? OR member_no LIKE ?')
        .all(`%${q}%`, `%${q}%`) as any[];
    }

    const refStmt = db.prepare('SELECT id, name, member_no FROM members WHERE id = ?');
    res.json(
      rows.map((m) => {
        const ref = m.referrer_id ? refStmt.get(m.referrer_id) : null;
        return {
          ...sanitizeMemberForClient(m),
          referrer: ref,
          referrerPath: m.referrer_path,
        };
      })
    );
  }
);

/**
 * 后台新建会员（自动完成手机号算法转换存储，并锁定一级推荐人及族谱全路径）
 */
adminRouter.post('/members', requireStaffPermission('members', 'pos', 'mobile_pos'), (req, res) => {
  try {
    const { name, phone, level, payPassword, referrerId, creditLimit, dietaryTags, dietaryNotes, tags } = req.body;
    if (!name || !isValidPhone(phone)) {
      return res.status(400).json({ error: '请填写姓名与合法的11位手机号' });
    }
    const pHash = hashRealPhone(phone);
    if (db.prepare('SELECT id FROM members WHERE phone_hash = ?').get(pHash)) {
      return res.status(400).json({ error: '该手机号已是会所会员' });
    }

    const obfPhone = obfuscatePhone(phone);
    const pwdObj = hashPayPassword(payPassword || '123456');

    const created = withTransaction(() => {
      let refId: number | null = null;
      let refPath = '/';
      if (referrerId) {
        const ref = db.prepare('SELECT id, referrer_path FROM members WHERE id = ?').get(Number(referrerId)) as any;
        if (ref) {
          refId = ref.id;
          refPath = `${ref.referrer_path}${ref.id}/`;
        }
      }
      const memberNo = generateBizNo('VIP').slice(0, 12);
      const info = db
        .prepare(
          `INSERT INTO members (
            member_no, name, phone_obfuscated, phone_hash, phone_last3, level,
            pay_password_hash, pay_password_salt, dietary_preferences,
            referrer_id, referrer_path, credit_limit, tags
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          memberNo,
          String(name).trim(),
          obfPhone,
          pHash,
          phone.slice(-3),
          level || 'GOLD',
          pwdObj.hash,
          pwdObj.salt,
          JSON.stringify({ tags: dietaryTags || [], notes: dietaryNotes || '' }),
          refId,
          refPath,
          Number(creditLimit || 0),
          JSON.stringify(tags || [])
        );

      const newId = Number(info.lastInsertRowid);
      grantNewMemberCampaignReward(newId, req.authUser?.name || '开户入会礼');
      return db.prepare('SELECT * FROM members WHERE id = ?').get(newId);
    });

    res.json(sanitizeMemberForClient(created));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 【最高安全特权】董事长/超级管理员凭二级口令临时解密查看真实手机号，并永久写入审计日志
 */
adminRouter.post('/members/:id/decrypt-phone', requireStaffPermission('members'), (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const { superDecryptPassword, reason } = req.body;

    if (req.authUser?.role !== 'SUPER_ADMIN' && req.authUser?.staffRole !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: '权限拒绝：仅限董事长/总经理最高特权账号调阅真实联系方式' });
    }

    const staff = db
      .prepare("SELECT * FROM staff_users WHERE id = ? AND role = 'SUPER_ADMIN'")
      .get(req.authUser.id) as any;

    if (!staff || staff.super_decrypt_pwd_hash !== hashStaffPwd(String(superDecryptPassword || ''))) {
      return res.status(403).json({ error: '特权二级安全口令验证失败' });
    }

    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
    if (!member) return res.status(404).json({ error: '会员不存在' });

    const realPhone = restorePhone(member.phone_obfuscated);

    db.prepare(
      `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, ip_address, reason)
       VALUES (?, ?, 'DECRYPT_PHONE', ?, ?, ?)`
    ).run(
      staff.name,
      staff.role,
      member.id,
      req.ip || '127.0.0.1',
      reason || '董事长特权核查'
    );

    res.json({
      memberId: member.id,
      memberName: member.name,
      obfuscatedPhone: member.phone_obfuscated,
      realPhone,
      auditRecorded: true,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 会员储值充值
 */
adminRouter.post('/members/:id/recharge', requireStaffPermission('members', 'pos', 'mobile_pos'), (req, res) => {
  try {
    res.json(
      rechargeMember({
        memberId: Number(req.params.id),
        ...req.body,
        operatorName: req.body?.operatorName || req.authUser?.name || '财务执事',
      })
    );
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 重置会员支付密码（防暴力锁死）
 */
adminRouter.post('/members/:id/reset-pay-password', requireStaffPermission('members', 'settings'), (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const { newPayPassword, operatorName } = req.body;
    const pwdObj = hashPayPassword(String(newPayPassword || '123456'));
    db.prepare('UPDATE members SET pay_password_hash = ?, pay_password_salt = ?, pay_pwd_fail_count = 0, status = ? WHERE id = ?').run(
      pwdObj.hash,
      pwdObj.salt,
      'ACTIVE',
      memberId
    );
    db.prepare(
      `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
       VALUES (?, ?, 'RESET_PAY_PWD', ?, '线下核验会员身份后重置6位支付密码')`
    ).run(operatorName || req.authUser?.name || '值班经理', req.authUser?.staffRole || 'MANAGER', memberId);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 白名单大佬月结挂账清账
 */
adminRouter.post('/members/:id/settle-credit', requireStaffPermission('members', 'pos', 'settings'), (req, res) => {
  try {
    const { operatorName, paymentChannel } = req.body;
    res.json(
      settleMemberCreditTab(
        Number(req.params.id),
        operatorName || req.authUser?.name || '财务主管',
        paymentChannel
      )
    );
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 后台人工绑定或变更会员的一级引荐人（自动同步更新族谱血缘路径）
 */
adminRouter.put('/members/:id/referrer', requireStaffPermission('members', 'settings'), (req, res) => {
  try {
    const memberId = Number(req.params.id);
    const { referrerId, operatorName } = req.body;
    const member = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) as any;
    if (!member) return res.status(404).json({ error: '会员不存在' });

    const nextRefId = referrerId ? Number(referrerId) : null;
    if (nextRefId === memberId) {
      return res.status(400).json({ error: '引荐人不能设置为会员本人' });
    }

    withTransaction(() => {
      let nextPath = '/';
      if (nextRefId) {
        const ref = db.prepare('SELECT id, name, referrer_path FROM members WHERE id = ?').get(nextRefId) as any;
        if (!ref) throw new Error('指定的引荐人不存在');
        if (String(ref.referrer_path || '/').includes(`/${memberId}/`)) {
          throw new Error('不能将下级会员设为上级引荐人（禁止循环绑定）');
        }
        nextPath = `${ref.referrer_path}${ref.id}/`;
      }

      const oldPrefix = `${member.referrer_path}${memberId}/`;
      const newPrefix = `${nextPath}${memberId}/`;

      db.prepare('UPDATE members SET referrer_id = ?, referrer_path = ? WHERE id = ?').run(nextRefId, nextPath, memberId);

      // 同步修正该会员名下子孙节点的血缘路径
      const descendants = db
        .prepare('SELECT id, referrer_path FROM members WHERE referrer_path LIKE ?')
        .all(`${oldPrefix}%`) as any[];
      const updStmt = db.prepare('UPDATE members SET referrer_path = ? WHERE id = ?');
      for (const d of descendants) {
        const updatedPath = String(d.referrer_path).replace(oldPrefix, newPrefix);
        updStmt.run(updatedPath, d.id);
      }

      db.prepare(
        `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
         VALUES (?, ?, 'BIND_REFERRER', ?, ?)`
      ).run(
        operatorName || req.authUser?.name || '后台执事',
        req.authUser?.staffRole || 'MANAGER',
        memberId,
        nextRefId ? `后台人工绑定引荐人 ID:${nextRefId}` : '后台解除引荐人绑定'
      );
    });

    res.json({ success: true, message: '引荐关系已更新并同步族谱' });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 后台完整全链路族谱关系树（前端隔离，后台全览）
 */
adminRouter.get('/referral-tree', requireStaffPermission('members', 'settings'), (_req, res) => {
  res.json(getAdminFullReferralTree());
});

/**
 * 推荐积分规则配置读写
 */
adminRouter.get('/referral-configs', requireStaffPermission('members', 'settings'), (_req, res) => {
  res.json(db.prepare('SELECT * FROM referral_configs ORDER BY id ASC').all());
});

adminRouter.put('/referral-configs/:id', requireStaffPermission('members', 'settings'), (req, res) => {
  try {
    const { selfRatio, level1Ratio, pointsToRmbRate, maxDeductPercent, isActive } = req.body;
    db.prepare(
      `UPDATE referral_configs
       SET self_ratio = ?, level1_ratio = ?, points_to_rmb_rate = ?, max_deduct_percent = ?, is_active = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(
      Number(selfRatio),
      Number(level1Ratio),
      Number(pointsToRmbRate ?? 1.0),
      Number(maxDeductPercent ?? 1.0),
      isActive ? 1 : 0,
      Number(req.params.id)
    );
    res.json(db.prepare('SELECT * FROM referral_configs WHERE id = ?').get(Number(req.params.id)));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * 资产转赠审计记录与安全操作日志
 */
adminRouter.get('/transfers', requireStaffPermission('members', 'settings', 'dashboard'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT at.*, sm.name as sender_name, sm.phone_obfuscated as sender_phone,
              rm.name as receiver_name, rm.phone_obfuscated as receiver_phone
       FROM asset_transfers at
       JOIN members sm ON at.sender_id = sm.id
       JOIN members rm ON at.receiver_id = rm.id
       ORDER BY at.id DESC LIMIT 60`
    )
    .all();
  res.json(rows);
});

adminRouter.get('/audit-logs', requireStaffPermission('members', 'settings'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT sal.*, m.name as target_member_name
       FROM security_audit_logs sal
       LEFT JOIN members m ON sal.target_member_id = m.id
       ORDER BY sal.id DESC LIMIT 80`
    )
    .all();
  res.json(rows);
});

/**
 * ==============================================================
 * 模块 1：会所店名、Logo与品牌参数自定义配置
 * ==============================================================
 */
adminRouter.get('/settings', (_req, res) => {
  const row = db.prepare('SELECT * FROM club_settings WHERE id = 1').get();
  res.json(row || {});
});

adminRouter.put('/settings', requireStaffPermission('settings'), (req, res) => {
  try {
    const {
      club_name,
      club_full_name,
      club_subtitle,
      logo_text,
      logo_url,
      hero_badge,
      hero_title,
      hero_desc,
      open_hours,
      contact_phone,
      club_address,
    } = req.body;

    db.prepare(
      `UPDATE club_settings
       SET club_name = ?, club_full_name = ?, club_subtitle = ?, logo_text = ?, logo_url = ?,
           hero_badge = ?, hero_title = ?, hero_desc = ?, open_hours = ?, contact_phone = ?,
           club_address = ?, updated_at = datetime('now', 'localtime')
       WHERE id = 1`
    ).run(
      club_name || '瀾庭',
      club_full_name || '澜庭雅集 · 私密会所',
      club_subtitle || 'LANTING PRIVATE CLUB',
      logo_text || '瀾',
      logo_url || '',
      hero_badge || '岁时雅集',
      hero_title || '大隐于市 · 盛筵待知音',
      hero_desc || '',
      open_hours || '11:00 - 23:30',
      contact_phone || '021-68889999',
      club_address || ''
    );

    res.json(db.prepare('SELECT * FROM club_settings WHERE id = 1').get());
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * ==============================================================
 * 模块 2：多级角色与员工账号权限管理（财务、采购、收银、客户经理等）
 * ==============================================================
 */
adminRouter.get('/roles', requireStaffPermission('settings'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM role_configs ORDER BY id ASC').all() as any[];
  res.json(
    rows.map((r) => ({
      ...r,
      permissions: JSON.parse(r.permissions || '[]'),
    }))
  );
});

adminRouter.put('/roles/:id', requireStaffPermission('settings'), (req, res) => {
  try {
    const { role_name, description, permissions } = req.body;
    db.prepare(
      `UPDATE role_configs
       SET role_name = ?, description = ?, permissions = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(role_name, description || '', JSON.stringify(permissions || []), Number(req.params.id));
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

adminRouter.get('/staff', requireStaffPermission('settings'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT su.id, su.username, su.name, su.role, su.is_active, su.created_at,
              rc.role_name, rc.permissions
       FROM staff_users su
       LEFT JOIN role_configs rc ON su.role = rc.role_code
       ORDER BY su.id ASC`
    )
    .all() as any[];
  res.json(
    rows.map((r) => ({
      ...r,
      roleName: r.role_name || r.role,
      permissions: JSON.parse(r.permissions || '[]'),
    }))
  );
});

adminRouter.post('/staff', requireStaffPermission('settings'), (req, res) => {
  try {
    const { username, password, name, role } = req.body;
    if (!username || !name || !role) {
      return res.status(400).json({ error: '登录账号、姓名与所属角色必填' });
    }
    if (!password || String(password).trim().length < 6) {
      return res.status(400).json({ error: '初始登录密码不能少于6位' });
    }
    const info = db
      .prepare(
        `INSERT INTO staff_users (username, password_hash, name, role, is_active)
         VALUES (?, ?, ?, ?, 1)`
      )
      .run(String(username).trim(), hashStaffPwd(String(password).trim()), String(name).trim(), role);
    res.json(
      db.prepare('SELECT id, username, name, role, is_active, created_at FROM staff_users WHERE id = ?').get(info.lastInsertRowid)
    );
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

adminRouter.put('/staff/:id', requireStaffPermission('settings'), (req, res) => {
  try {
    const staffId = Number(req.params.id);
    const { name, role, is_active, newPassword } = req.body;
    db.prepare('UPDATE staff_users SET name = ?, role = ?, is_active = ? WHERE id = ?').run(
      name,
      role,
      is_active ? 1 : 0,
      staffId
    );
    if (newPassword && String(newPassword).trim()) {
      db.prepare('UPDATE staff_users SET password_hash = ? WHERE id = ?').run(
        hashStaffPwd(String(newPassword).trim()),
        staffId
      );
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * ==============================================================
 * 模块 3：营销活动管理（赠送积分、现金礼金、实物礼品配置）
 * ==============================================================
 */
adminRouter.get('/campaigns', requireStaffPermission('campaigns', 'pos', 'mobile_pos', 'members'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM campaigns ORDER BY threshold_amount ASC, id DESC').all();
  res.json(rows);
});

adminRouter.post('/campaigns', requireStaffPermission('campaigns', 'settings'), (req, res) => {
  try {
    const {
      title,
      campaign_type,
      threshold_amount,
      bonus_cash,
      bonus_points,
      gift_product_id,
      gift_name,
      gift_qty,
      badge_text,
      description,
      start_date,
      end_date,
      is_active,
    } = req.body;

    let resolvedGiftName = gift_name || '';
    if (gift_product_id && !resolvedGiftName) {
      const prod = db.prepare('SELECT name, unit FROM products WHERE id = ?').get(Number(gift_product_id)) as any;
      if (prod) resolvedGiftName = `${prod.name} (${prod.unit})`;
    }

    const info = db
      .prepare(
        `INSERT INTO campaigns (
          campaign_code, title, campaign_type, threshold_amount, bonus_cash, bonus_points,
          gift_product_id, gift_name, gift_qty, badge_text, description, start_date, end_date, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateBizNo('CMP'),
        title,
        campaign_type || 'RECHARGE_PROMO',
        Number(threshold_amount || 0),
        Number(bonus_cash || 0),
        Number(bonus_points || 0),
        gift_product_id ? Number(gift_product_id) : null,
        resolvedGiftName,
        Number(gift_qty || 0),
        badge_text || '',
        description || '',
        start_date || '2026-01-01',
        end_date || '2027-12-31',
        is_active === false ? 0 : 1
      );
    res.json(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(info.lastInsertRowid));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

adminRouter.put('/campaigns/:id', requireStaffPermission('campaigns', 'settings'), (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      title,
      campaign_type,
      threshold_amount,
      bonus_cash,
      bonus_points,
      gift_product_id,
      gift_name,
      gift_qty,
      badge_text,
      description,
      is_active,
    } = req.body;

    let resolvedGiftName = gift_name || '';
    if (gift_product_id) {
      const prod = db.prepare('SELECT name, unit FROM products WHERE id = ?').get(Number(gift_product_id)) as any;
      if (prod) resolvedGiftName = `${prod.name} (${prod.unit})`;
    }

    db.prepare(
      `UPDATE campaigns
       SET title = ?, campaign_type = ?, threshold_amount = ?, bonus_cash = ?, bonus_points = ?,
           gift_product_id = ?, gift_name = ?, gift_qty = ?, badge_text = ?, description = ?, is_active = ?
       WHERE id = ?`
    ).run(
      title,
      campaign_type || 'RECHARGE_PROMO',
      Number(threshold_amount || 0),
      Number(bonus_cash || 0),
      Number(bonus_points || 0),
      gift_product_id ? Number(gift_product_id) : null,
      resolvedGiftName,
      Number(gift_qty || 0),
      badge_text || '',
      description || '',
      is_active ? 1 : 0,
      id
    );
    res.json(db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id));
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

adminRouter.delete('/campaigns/:id', requireStaffPermission('campaigns', 'settings'), (req, res) => {
  db.prepare('DELETE FROM campaigns WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

/**
 * ==============================================================
 * 模块 4：库存台账、出入库登记与实物盘点平账系统
 * ==============================================================
 */
adminRouter.get('/inventory/overview', requireStaffPermission('inventory', 'custody', 'settings'), (_req, res) => {
  const products = db
    .prepare('SELECT * FROM products ORDER BY status ASC, category ASC, id ASC')
    .all() as any[];

  const enrichedProducts = products.map((p) => ({
    ...p,
    isLowStock:
      p.status === 'ACTIVE' &&
      p.category !== 'DINING' &&
      p.category !== 'MAHJONG' &&
      p.stock_qty <= (p.min_safety_stock || 10),
    stockValue: Number(((p.cost_price || p.price * 0.55) * p.stock_qty).toFixed(2)),
  }));

  const physicalProducts = enrichedProducts.filter(
    (p) => p.status === 'ACTIVE' && p.category !== 'DINING' && p.category !== 'MAHJONG'
  );
  const totalValuation = physicalProducts.reduce((sum, p) => sum + p.stockValue, 0);
  const lowStockCount = physicalProducts.filter((p) => p.isLowStock).length;

  const logs = db.prepare('SELECT * FROM inventory_logs ORDER BY id DESC LIMIT 50').all();
  const stocktakes = db.prepare('SELECT * FROM stocktakes ORDER BY id DESC LIMIT 30').all();

  res.json({
    summary: {
      totalSku: physicalProducts.length,
      lowStockCount,
      totalValuation: Number(totalValuation.toFixed(2)),
      totalStocktakes: stocktakes.length,
    },
    products: enrichedProducts,
    logs,
    stocktakes,
  });
});

// 采购入库 / 报损出库 / 安全库存线调整
adminRouter.post('/inventory/adjust', requireStaffPermission('inventory', 'settings'), (req, res) => {
  try {
    const { productId, changeType, quantity, unitCost, minSafetyStock, remark, operatorName } = req.body;
    const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(productId)) as any;
    if (!prod) return res.status(404).json({ error: '商品不存在' });

    const qty = Math.abs(Number(quantity || 0));
    if (qty <= 0 && minSafetyStock === undefined) {
      return res.status(400).json({ error: '变动数量必须大于0' });
    }

    const result = withTransaction(() => {
      const isIn = changeType === 'PURCHASE_IN';
      const signedDelta = qty > 0 ? (isIn ? qty : -qty) : 0;
      const beforeStock = prod.stock_qty;
      const afterStock = Math.max(0, beforeStock + signedDelta);
      const nextCost = unitCost !== undefined && Number(unitCost) > 0 ? Number(unitCost) : prod.cost_price;
      const nextSafety =
        minSafetyStock !== undefined ? Number(minSafetyStock) : prod.min_safety_stock;

      db.prepare('UPDATE products SET stock_qty = ?, cost_price = ?, min_safety_stock = ? WHERE id = ?').run(
        afterStock,
        nextCost,
        nextSafety,
        prod.id
      );

      if (signedDelta !== 0) {
        db.prepare(
          `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          generateBizNo('INV'),
          prod.id,
          prod.name,
          changeType || 'PURCHASE_IN',
          signedDelta,
          beforeStock,
          afterStock,
          nextCost,
          remark || (isIn ? '采购入库' : '库房出库核减'),
          operatorName || req.authUser?.name || '采购库管'
        );
      }

      return db.prepare('SELECT * FROM products WHERE id = ?').get(prod.id);
    });

    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 提交库存盘点单并一键平账修正账面库存
adminRouter.post('/inventory/stocktakes', requireStaffPermission('inventory', 'settings'), (req, res) => {
  try {
    const { scopeCategory, operatorName, remark, items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: '盘点明细不能为空' });
    }

    const resolvedOperator = operatorName || req.authUser?.name || '库管主管';

    const created = withTransaction(() => {
      const stocktakeNo = generateBizNo('STK');
      let abnormalCount = 0;
      let diffAmountTotal = 0;

      const info = db
        .prepare(
          `INSERT INTO stocktakes (stocktake_no, scope_category, total_sku_count, abnormal_sku_count, diff_amount_total, status, operator_name, remark)
           VALUES (?, ?, ?, 0, 0, 'COMPLETED', ?, ?)`
        )
        .run(
          stocktakeNo,
          scopeCategory || 'ALL',
          items.length,
          resolvedOperator,
          remark || '例行实物盘点平账'
        );

      const stocktakeId = Number(info.lastInsertRowid);
      const insItem = db.prepare(
        `INSERT INTO stocktake_items (
          stocktake_id, product_id, sku_code, product_name, category, unit,
          system_qty, actual_qty, diff_qty, unit_price, diff_amount, reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const it of items) {
        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(it.productId)) as any;
        if (!prod) continue;
        const sysQty = Number(prod.stock_qty);
        const actQty = Math.max(0, Number(it.actualQty ?? sysQty));
        const diffQty = actQty - sysQty;
        const unitCost = Number(prod.cost_price || prod.price * 0.55);
        const diffAmt = Number((diffQty * unitCost).toFixed(2));

        insItem.run(
          stocktakeId,
          prod.id,
          prod.sku_code,
          prod.name,
          prod.category,
          prod.unit,
          sysQty,
          actQty,
          diffQty,
          unitCost,
          diffAmt,
          it.reason || (diffQty === 0 ? '账实相符' : diffQty > 0 ? '盘盈入账' : '盘亏核销')
        );

        if (diffQty !== 0) {
          abnormalCount += 1;
          diffAmountTotal += diffAmt;
          db.prepare('UPDATE products SET stock_qty = ? WHERE id = ?').run(actQty, prod.id);
          db.prepare(
            `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
             VALUES (?, ?, ?, 'STOCKTAKE_ADJUST', ?, ?, ?, ?, ?, ?)`
          ).run(
            generateBizNo('INV'),
            prod.id,
            prod.name,
            diffQty,
            sysQty,
            actQty,
            unitCost,
            `盘点单 ${stocktakeNo} 平账修正（${it.reason || (diffQty > 0 ? '盘盈' : '盘亏')}）`,
            resolvedOperator
          );
        }
      }

      db.prepare('UPDATE stocktakes SET abnormal_sku_count = ?, diff_amount_total = ? WHERE id = ?').run(
        abnormalCount,
        Number(diffAmountTotal.toFixed(2)),
        stocktakeId
      );

      return db.prepare('SELECT * FROM stocktakes WHERE id = ?').get(stocktakeId);
    });

    res.json(created);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

adminRouter.get('/inventory/stocktakes/:id', requireStaffPermission('inventory', 'custody', 'settings'), (req, res) => {
  const st = db.prepare('SELECT * FROM stocktakes WHERE id = ?').get(Number(req.params.id));
  if (!st) return res.status(404).json({ error: '盘点单不存在' });
  const items = db
    .prepare('SELECT * FROM stocktake_items WHERE stocktake_id = ? ORDER BY id ASC')
    .all(Number(req.params.id));
  res.json({ stocktake: st, items });
});
