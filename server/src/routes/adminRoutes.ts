import crypto from 'node:crypto';
import { Router } from 'express';
import { db, withTransaction } from '../db/database';
import { hashRealPhone, isValidPhone, obfuscatePhone, restorePhone } from '../utils/phoneCipher';
import {
  generateBizNo,
  hashPayPassword,
  hashStaffPassword,
  signAuthToken,
  verifyStaffPassword,
} from '../utils/security';
import {
  confirmOnlineOrder,
  grantNewMemberCampaignReward,
  rechargeMember,
  rejectOnlineOrder,
  settleMemberCreditTab,
} from '../services/orderService';
import { getAdminFullReferralTree } from '../services/referralService';
import {
  createShiftSettlement,
  generateBossDailyBriefing,
  getDashboardSummary,
  getMemberCareAlerts,
  getShiftSettlementPreview,
  listShiftSettlements,
} from '../services/reportService';
import { sanitizeMemberForClient } from './memberRoutes';
import { asyncRoute, requireStaffPermission } from '../middleware/authMiddleware';
import {
  GatewayKey,
  getAllGatewayConfigsForAdmin,
  getPublicGatewayStatus,
  saveGatewayConfig,
  validateGatewayConfig,
} from '../services/gatewayConfigService';

export const adminRouter = Router();

/**
 * 员工/店长/财务/采购/收银/客户经理/董事长登录（支持 PBKDF2 与历史 SHA-256 平滑升级）
 */
adminRouter.post(
  '/login',
  asyncRoute(async (req, res) => {
    const { username, password } = req.body;
    const staff = await db.get<any>(
      'SELECT * FROM staff_users WHERE username = ? AND is_active = 1',
      [String(username || '').trim()]
    );

    const pwdCheck = staff ? verifyStaffPassword(String(password || ''), staff.password_hash) : { valid: false, needsRehash: false };
    if (!staff || !pwdCheck.valid) {
      return res.status(401).json({ error: '登录账号或密码不正确' });
    }
    if (pwdCheck.needsRehash) {
      await db.run('UPDATE staff_users SET password_hash = ? WHERE id = ?', [
        hashStaffPassword(String(password || '')),
        staff.id,
      ]);
    }
    await db.run(
      `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, ip_address, reason)
       VALUES (?, ?, 'STAFF_LOGIN', ?, ?)`,
      [staff.name, staff.role, req.ip || '127.0.0.1', `员工账号 ${staff.username} 登录内务台`]
    );

    const roleRow = await db.get<any>('SELECT * FROM role_configs WHERE role_code = ?', [staff.role]);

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
  })
);

/**
 * 获取当前已登录后台员工的身份与实时权限矩阵
 */
adminRouter.get(
  '/me',
  requireStaffPermission(),
  asyncRoute(async (req, res) => {
    const staff = await db.get<any>(
      'SELECT id, username, name, role, is_active FROM staff_users WHERE id = ?',
      [req.authUser!.id]
    );
    if (!staff || !staff.is_active) {
      return res.status(401).json({ error: '账号不存在或已被停用' });
    }
    const roleRow = await db.get<any>('SELECT * FROM role_configs WHERE role_code = ?', [staff.role]);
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
  })
);

/**
 * 员工修改本人登录密码
 */
adminRouter.put(
  '/me/password',
  requireStaffPermission(),
  asyncRoute(async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    if (!newPassword || String(newPassword).trim().length < 6) {
      return res.status(400).json({ error: '新密码长度不能少于6位' });
    }
    const staff = await db.get<any>('SELECT * FROM staff_users WHERE id = ?', [req.authUser!.id]);
    const oldCheck = staff ? verifyStaffPassword(String(oldPassword || ''), staff.password_hash) : { valid: false };
    if (!staff || !oldCheck.valid) {
      return res.status(400).json({ error: '原登录密码验证不正确' });
    }
    await db.run('UPDATE staff_users SET password_hash = ? WHERE id = ?', [
      hashStaffPassword(String(newPassword).trim()),
      staff.id,
    ]);
    res.json({ success: true, message: '登录密码已更新' });
  })
);

/**
 * 运营驾驶舱看板
 */
adminRouter.get(
  '/dashboard',
  requireStaffPermission('dashboard'),
  asyncRoute(async (_req, res) => {
    res.json(await getDashboardSummary());
  })
);

/**
 * 老板每日经营简报
 */
adminRouter.get(
  '/boss-briefing',
  requireStaffPermission('dashboard'),
  asyncRoute(async (req, res) => {
    const date = req.query.date ? String(req.query.date) : undefined;
    res.json(await generateBossDailyBriefing(date));
  })
);

/**
 * 会员列表（默认仅返回加密转换后的馆内识别号，绝不下发明文手机号）
 */
adminRouter.get(
  '/members',
  requireStaffPermission('members', 'pos', 'mobile_pos', 'bookings', 'custody', 'dashboard'),
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || '').trim();
    let rows: any[];

    if (!q) {
      rows = await db.all<any>('SELECT * FROM members ORDER BY id ASC');
    } else if (isValidPhone(q)) {
      const hash = hashRealPhone(q);
      rows = await db.all<any>('SELECT * FROM members WHERE phone_hash = ? OR phone_obfuscated = ?', [
        hash,
        q,
      ]);
    } else if (/^\d{3}$/.test(q)) {
      rows = await db.all<any>('SELECT * FROM members WHERE phone_last3 = ?', [q]);
    } else {
      rows = await db.all<any>('SELECT * FROM members WHERE name LIKE ? OR member_no LIKE ?', [
        `%${q}%`,
        `%${q}%`,
      ]);
    }

    const result = await Promise.all(
      rows.map(async (m) => {
        const ref = m.referrer_id
          ? (await db.get<any>('SELECT id, name, member_no FROM members WHERE id = ?', [m.referrer_id])) || null
          : null;
        return {
          ...sanitizeMemberForClient(m),
          referrer: ref,
          referrerPath: m.referrer_path,
        };
      })
    );
    res.json(result);
  })
);

/**
 * 后台新建会员（自动完成手机号算法转换存储，并锁定一级推荐人及族谱全路径）
 */
adminRouter.post(
  '/members',
  requireStaffPermission('members', 'pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      const { name, phone, level, payPassword, referrerId, creditLimit, dietaryTags, dietaryNotes, tags } = req.body;
      if (!name || !isValidPhone(phone)) {
        return res.status(400).json({ error: '请填写姓名与合法的11位手机号' });
      }
      const pHash = hashRealPhone(phone);
      if (await db.get('SELECT id FROM members WHERE phone_hash = ?', [pHash])) {
        return res.status(400).json({ error: '该手机号已是会所会员' });
      }

      const obfPhone = obfuscatePhone(phone);
      const pwdObj = hashPayPassword(payPassword || '123456');

      const created = await withTransaction(async () => {
        let refId: number | null = null;
        let refPath = '/';
        if (referrerId) {
          const ref = await db.get<any>('SELECT id, referrer_path FROM members WHERE id = ?', [
            Number(referrerId),
          ]);
          if (ref) {
            refId = ref.id;
            refPath = `${ref.referrer_path}${ref.id}/`;
          }
        }
        const memberNo = generateBizNo('VIP').slice(0, 12);
        const info = await db.run(
          `INSERT INTO members (
            member_no, name, phone_obfuscated, phone_hash, phone_last3, level,
            pay_password_hash, pay_password_salt, dietary_preferences,
            referrer_id, referrer_path, credit_limit, tags
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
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
            JSON.stringify(tags || []),
          ]
        );

        const newId = Number(info.lastInsertRowid);
        await grantNewMemberCampaignReward(newId, req.authUser?.name || '开户入会礼');
        return await db.get<any>('SELECT * FROM members WHERE id = ?', [newId]);
      });

      res.json(sanitizeMemberForClient(created));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 【最高安全特权】董事长/超级管理员凭二级口令临时解密查看真实手机号，并永久写入审计日志
 */
adminRouter.post(
  '/members/:id/decrypt-phone',
  requireStaffPermission('members'),
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { superDecryptPassword, reason } = req.body;

      if (req.authUser?.role !== 'SUPER_ADMIN' && req.authUser?.staffRole !== 'SUPER_ADMIN') {
        return res.status(403).json({ error: '权限拒绝：仅限董事长/总经理最高特权账号调阅真实联系方式' });
      }

      const staff = await db.get<any>(
        "SELECT * FROM staff_users WHERE id = ? AND role = 'SUPER_ADMIN'",
        [req.authUser.id]
      );

      const superPwdCheck = staff
        ? verifyStaffPassword(String(superDecryptPassword || ''), staff.super_decrypt_pwd_hash || '')
        : { valid: false };
      if (!staff || !superPwdCheck.valid) {
        return res.status(403).json({ error: '特权二级安全口令验证失败' });
      }

      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      const realPhone = restorePhone(member.phone_obfuscated);

      await db.run(
        `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, ip_address, reason)
         VALUES (?, ?, 'DECRYPT_PHONE', ?, ?, ?)`,
        [staff.name, staff.role, member.id, req.ip || '127.0.0.1', reason || '董事长特权核查']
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
  })
);

/**
 * 会员储值充值
 */
adminRouter.post(
  '/members/:id/recharge',
  requireStaffPermission('members', 'pos', 'mobile_pos'),
  asyncRoute(async (req, res) => {
    try {
      res.json(
        await rechargeMember({
          memberId: Number(req.params.id),
          ...req.body,
          operatorName: req.body?.operatorName || req.authUser?.name || '财务执事',
        })
      );
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 重置会员支付密码（防暴力锁死）
 */
adminRouter.post(
  '/members/:id/reset-pay-password',
  requireStaffPermission('members', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { newPayPassword, operatorName } = req.body;
      const pwdObj = hashPayPassword(String(newPayPassword || '123456'));
      await db.run(
        'UPDATE members SET pay_password_hash = ?, pay_password_salt = ?, pay_pwd_fail_count = 0, status = ? WHERE id = ?',
        [pwdObj.hash, pwdObj.salt, 'ACTIVE', memberId]
      );
      await db.run(
        `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
         VALUES (?, ?, 'RESET_PAY_PWD', ?, '线下核验会员身份后重置6位支付密码')`,
        [operatorName || req.authUser?.name || '值班经理', req.authUser?.staffRole || 'MANAGER', memberId]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 白名单大佬月结挂账清账
 */
adminRouter.post(
  '/members/:id/settle-credit',
  requireStaffPermission('members', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const { operatorName, paymentChannel } = req.body;
      res.json(
        await settleMemberCreditTab(
          Number(req.params.id),
          operatorName || req.authUser?.name || '财务主管',
          paymentChannel
        )
      );
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 后台人工绑定或变更会员的一级引荐人（自动同步更新族谱血缘路径）
 */
adminRouter.put(
  '/members/:id/referrer',
  requireStaffPermission('members', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const memberId = Number(req.params.id);
      const { referrerId, operatorName } = req.body;
      const member = await db.get<any>('SELECT * FROM members WHERE id = ?', [memberId]);
      if (!member) return res.status(404).json({ error: '会员不存在' });

      const nextRefId = referrerId ? Number(referrerId) : null;
      if (nextRefId === memberId) {
        return res.status(400).json({ error: '引荐人不能设置为会员本人' });
      }

      await withTransaction(async () => {
        let nextPath = '/';
        if (nextRefId) {
          const ref = await db.get<any>('SELECT id, name, referrer_path FROM members WHERE id = ?', [nextRefId]);
          if (!ref) throw new Error('指定的引荐人不存在');
          if (String(ref.referrer_path || '/').includes(`/${memberId}/`)) {
            throw new Error('不能将下级会员设为上级引荐人（禁止循环绑定）');
          }
          nextPath = `${ref.referrer_path}${ref.id}/`;
        }

        const oldPrefix = `${member.referrer_path}${memberId}/`;
        const newPrefix = `${nextPath}${memberId}/`;

        await db.run('UPDATE members SET referrer_id = ?, referrer_path = ? WHERE id = ?', [
          nextRefId,
          nextPath,
          memberId,
        ]);

        // 同步修正该会员名下子孙节点的血缘路径
        const descendants = await db.all<any>('SELECT id, referrer_path FROM members WHERE referrer_path LIKE ?', [
          `${oldPrefix}%`,
        ]);
        for (const d of descendants) {
          const updatedPath = String(d.referrer_path).replace(oldPrefix, newPrefix);
          await db.run('UPDATE members SET referrer_path = ? WHERE id = ?', [updatedPath, d.id]);
        }

        await db.run(
          `INSERT INTO security_audit_logs (operator_name, operator_role, action_type, target_member_id, reason)
           VALUES (?, ?, 'BIND_REFERRER', ?, ?)`,
          [
            operatorName || req.authUser?.name || '后台执事',
            req.authUser?.staffRole || 'MANAGER',
            memberId,
            nextRefId ? `后台人工绑定引荐人 ID:${nextRefId}` : '后台解除引荐人绑定',
          ]
        );
      });

      res.json({ success: true, message: '引荐关系已更新并同步族谱' });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 后台完整全链路族谱关系树（前端隔离，后台全览）
 */
adminRouter.get(
  '/referral-tree',
  requireStaffPermission('members', 'settings'),
  asyncRoute(async (_req, res) => {
    res.json(await getAdminFullReferralTree());
  })
);

/**
 * 推荐积分规则配置读写
 */
adminRouter.get(
  '/referral-configs',
  requireStaffPermission('members', 'settings'),
  asyncRoute(async (_req, res) => {
    res.json(await db.all('SELECT * FROM referral_configs ORDER BY id ASC'));
  })
);

adminRouter.put(
  '/referral-configs/:id',
  requireStaffPermission('members', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const { selfRatio, level1Ratio, pointsToRmbRate, maxDeductPercent, isActive } = req.body;
      await db.run(
        `UPDATE referral_configs
         SET self_ratio = ?, level1_ratio = ?, points_to_rmb_rate = ?, max_deduct_percent = ?, is_active = ?, updated_at = NOW()
         WHERE id = ?`,
        [
          Number(selfRatio),
          Number(level1Ratio),
          Number(pointsToRmbRate ?? 1.0),
          Number(maxDeductPercent ?? 1.0),
          isActive ? 1 : 0,
          Number(req.params.id),
        ]
      );
      res.json(await db.get('SELECT * FROM referral_configs WHERE id = ?', [Number(req.params.id)]));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * 资产转赠审计记录与安全操作日志
 */
adminRouter.get(
  '/transfers',
  requireStaffPermission('members', 'settings', 'dashboard'),
  asyncRoute(async (_req, res) => {
    const rows = await db.all(
      `SELECT at.*, sm.name as sender_name, sm.phone_obfuscated as sender_phone,
              rm.name as receiver_name, rm.phone_obfuscated as receiver_phone
       FROM asset_transfers at
       JOIN members sm ON at.sender_id = sm.id
       JOIN members rm ON at.receiver_id = rm.id
       ORDER BY at.id DESC LIMIT 60`
    );
    res.json(rows);
  })
);

adminRouter.get(
  '/audit-logs',
  requireStaffPermission('members', 'settings'),
  asyncRoute(async (_req, res) => {
    const rows = await db.all(
      `SELECT sal.*, m.name as target_member_name
       FROM security_audit_logs sal
       LEFT JOIN members m ON sal.target_member_id = m.id
       ORDER BY sal.id DESC LIMIT 80`
    );
    res.json(rows);
  })
);

/**
 * ==============================================================
 * 模块 1：会所店名、Logo与品牌参数自定义配置
 * ==============================================================
 */
adminRouter.get(
  '/settings',
  asyncRoute(async (_req, res) => {
    const row = await db.get('SELECT * FROM club_settings WHERE id = 1');
    res.json(row || {});
  })
);

adminRouter.put(
  '/settings',
  requireStaffPermission('settings'),
  asyncRoute(async (req, res) => {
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
        client_portal_url,
      } = req.body;

      await db.run(
        `UPDATE club_settings
         SET club_name = ?, club_full_name = ?, club_subtitle = ?, logo_text = ?, logo_url = ?,
             hero_badge = ?, hero_title = ?, hero_desc = ?, open_hours = ?, contact_phone = ?,
             club_address = ?, client_portal_url = ?, updated_at = NOW()
         WHERE id = 1`,
        [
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
          club_address || '',
          String(client_portal_url || '').trim(),
        ]
      );

      res.json(await db.get('SELECT * FROM club_settings WHERE id = 1'));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * ==============================================================
 * 模块 1B：微信支付、支付宝、短信网关集中后台配置（密钥加密存储与脱敏读取）
 * ==============================================================
 */
adminRouter.get(
  '/gateways/public-status',
  asyncRoute(async (_req, res) => {
    res.json(await getPublicGatewayStatus());
  })
);

adminRouter.get(
  '/gateways',
  requireStaffPermission('settings'),
  asyncRoute(async (_req, res) => {
    res.json(await getAllGatewayConfigsForAdmin());
  })
);

adminRouter.put(
  '/gateways/:key',
  requireStaffPermission('settings'),
  asyncRoute(async (req, res) => {
    try {
      const key = String(req.params.key || '').toUpperCase() as GatewayKey;
      const saved = await saveGatewayConfig(
        key,
        req.body,
        req.authUser?.name || 'SYSTEM',
        req.authUser?.staffRole || req.authUser?.role || 'STAFF'
      );
      res.json(saved);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.post(
  '/gateways/:key/validate',
  requireStaffPermission('settings'),
  asyncRoute(async (req, res) => {
    try {
      const key = String(req.params.key || '').toUpperCase() as GatewayKey;
      res.json(await validateGatewayConfig(key));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * ==============================================================
 * 模块 2：多级角色与员工账号权限管理（财务、采购、收银、客户经理等）
 * ==============================================================
 */
adminRouter.get(
  '/roles',
  requireStaffPermission('settings'),
  asyncRoute(async (_req, res) => {
    const rows = await db.all<any>('SELECT * FROM role_configs ORDER BY id ASC');
    res.json(
      rows.map((r) => ({
        ...r,
        permissions: JSON.parse(r.permissions || '[]'),
      }))
    );
  })
);

adminRouter.put(
  '/roles/:id',
  requireStaffPermission('settings'),
  asyncRoute(async (req, res) => {
    try {
      const { role_name, description, permissions } = req.body;
      await db.run(
        `UPDATE role_configs
         SET role_name = ?, description = ?, permissions = ?, updated_at = NOW()
         WHERE id = ?`,
        [role_name, description || '', JSON.stringify(permissions || []), Number(req.params.id)]
      );
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.get(
  '/staff',
  requireStaffPermission('settings'),
  asyncRoute(async (_req, res) => {
    const rows = await db.all<any>(
      `SELECT su.id, su.username, su.name, su.role, su.is_active, su.created_at,
              rc.role_name, rc.permissions
       FROM staff_users su
       LEFT JOIN role_configs rc ON su.role = rc.role_code
       ORDER BY su.id ASC`
    );
    res.json(
      rows.map((r) => ({
        ...r,
        roleName: r.role_name || r.role,
        permissions: JSON.parse(r.permissions || '[]'),
      }))
    );
  })
);

adminRouter.post(
  '/staff',
  requireStaffPermission('settings'),
  asyncRoute(async (req, res) => {
    try {
      const { username, password, name, role } = req.body;
      if (!username || !name || !role) {
        return res.status(400).json({ error: '登录账号、姓名与所属角色必填' });
      }
      if (!password || String(password).trim().length < 6) {
        return res.status(400).json({ error: '初始登录密码不能少于6位' });
      }
      const info = await db.run(
        `INSERT INTO staff_users (username, password_hash, name, role, is_active)
         VALUES (?, ?, ?, ?, 1)`,
        [String(username).trim(), hashStaffPassword(String(password).trim()), String(name).trim(), role]
      );
      res.json(
        await db.get('SELECT id, username, name, role, is_active, created_at FROM staff_users WHERE id = ?', [
          info.lastInsertRowid,
        ])
      );
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.put(
  '/staff/:id',
  requireStaffPermission('settings'),
  asyncRoute(async (req, res) => {
    try {
      const staffId = Number(req.params.id);
      const { name, role, is_active, newPassword } = req.body;
      await db.run('UPDATE staff_users SET name = ?, role = ?, is_active = ? WHERE id = ?', [
        name,
        role,
        is_active ? 1 : 0,
        staffId,
      ]);
      if (newPassword && String(newPassword).trim()) {
        await db.run('UPDATE staff_users SET password_hash = ? WHERE id = ?', [
          hashStaffPassword(String(newPassword).trim()),
          staffId,
        ]);
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

/**
 * ==============================================================
 * 模块 3：营销活动管理（赠送积分、现金礼金、实物礼品配置）
 * ==============================================================
 */
adminRouter.get(
  '/campaigns',
  requireStaffPermission('campaigns', 'pos', 'mobile_pos', 'members'),
  asyncRoute(async (_req, res) => {
    const rows = await db.all('SELECT * FROM campaigns ORDER BY threshold_amount ASC, id DESC');
    res.json(rows);
  })
);

adminRouter.post(
  '/campaigns',
  requireStaffPermission('campaigns', 'settings'),
  asyncRoute(async (req, res) => {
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
        const prod = await db.get<any>('SELECT name, unit FROM products WHERE id = ?', [Number(gift_product_id)]);
        if (prod) resolvedGiftName = `${prod.name} (${prod.unit})`;
      }

      const info = await db.run(
        `INSERT INTO campaigns (
          campaign_code, title, campaign_type, threshold_amount, bonus_cash, bonus_points,
          gift_product_id, gift_name, gift_qty, badge_text, description, start_date, end_date, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
          is_active === false ? 0 : 1,
        ]
      );
      res.json(await db.get('SELECT * FROM campaigns WHERE id = ?', [info.lastInsertRowid]));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.put(
  '/campaigns/:id',
  requireStaffPermission('campaigns', 'settings'),
  asyncRoute(async (req, res) => {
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
        const prod = await db.get<any>('SELECT name, unit FROM products WHERE id = ?', [Number(gift_product_id)]);
        if (prod) resolvedGiftName = `${prod.name} (${prod.unit})`;
      }

      await db.run(
        `UPDATE campaigns
         SET title = ?, campaign_type = ?, threshold_amount = ?, bonus_cash = ?, bonus_points = ?,
             gift_product_id = ?, gift_name = ?, gift_qty = ?, badge_text = ?, description = ?, is_active = ?
         WHERE id = ?`,
        [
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
          id,
        ]
      );
      res.json(await db.get('SELECT * FROM campaigns WHERE id = ?', [id]));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.delete(
  '/campaigns/:id',
  requireStaffPermission('campaigns', 'settings'),
  asyncRoute(async (req, res) => {
    await db.run('DELETE FROM campaigns WHERE id = ?', [Number(req.params.id)]);
    res.json({ success: true });
  })
);

/**
 * ==============================================================
 * 模块 4：库存台账、出入库登记与实物盘点平账系统
 * ==============================================================
 */
adminRouter.get(
  '/inventory/overview',
  requireStaffPermission('inventory', 'custody', 'settings'),
  asyncRoute(async (_req, res) => {
    const [products, categories] = await Promise.all([
      db.all<any>('SELECT * FROM products ORDER BY status ASC, category ASC, id ASC'),
      db.all<any>('SELECT * FROM product_categories ORDER BY sort_order ASC, id ASC'),
    ]);

    const serviceCatSet = new Set<string>(['DINING', 'MAHJONG', 'TEAROOM', 'SERVICE']);
    for (const c of categories) {
      if (c.category_type === 'SERVICE') {
        serviceCatSet.add(String(c.code || '').toUpperCase());
      }
    }

    const enrichedProducts = products.map((p) => {
      const isSvc = serviceCatSet.has(String(p.category || '').toUpperCase());
      return {
        ...p,
        isServiceCategory: isSvc,
        isLowStock: p.status === 'ACTIVE' && !isSvc && p.stock_qty <= (p.min_safety_stock || 10),
        stockValue: Number(((p.cost_price || p.price * 0.55) * p.stock_qty).toFixed(2)),
      };
    });

    const physicalProducts = enrichedProducts.filter((p) => p.status === 'ACTIVE' && !p.isServiceCategory);
    const totalValuation = physicalProducts.reduce((sum, p) => sum + p.stockValue, 0);
    const lowStockCount = physicalProducts.filter((p) => p.isLowStock).length;

    const logs = await db.all('SELECT * FROM inventory_logs ORDER BY id DESC LIMIT 50');
    const stocktakes = await db.all('SELECT * FROM stocktakes ORDER BY id DESC LIMIT 30');

    res.json({
      summary: {
        totalSku: physicalProducts.length,
        lowStockCount,
        totalValuation: Number(totalValuation.toFixed(2)),
        totalStocktakes: stocktakes.length,
      },
      categories,
      products: enrichedProducts,
      logs,
      stocktakes,
    });
  })
);

// 采购入库 / 报损出库 / 安全库存线调整
adminRouter.post(
  '/inventory/adjust',
  requireStaffPermission('inventory', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const { productId, changeType, quantity, unitCost, minSafetyStock, remark, operatorName } = req.body;
      const prod = await db.get<any>('SELECT * FROM products WHERE id = ?', [Number(productId)]);
      if (!prod) return res.status(404).json({ error: '商品不存在' });

      const qty = Math.abs(Number(quantity || 0));
      if (qty <= 0 && minSafetyStock === undefined) {
        return res.status(400).json({ error: '变动数量必须大于0' });
      }

      const result = await withTransaction(async () => {
        const isIn = changeType === 'PURCHASE_IN';
        const signedDelta = qty > 0 ? (isIn ? qty : -qty) : 0;
        const beforeStock = prod.stock_qty;
        const afterStock = Math.max(0, beforeStock + signedDelta);
        const nextCost = unitCost !== undefined && Number(unitCost) > 0 ? Number(unitCost) : prod.cost_price;
        const nextSafety = minSafetyStock !== undefined ? Number(minSafetyStock) : prod.min_safety_stock;

        await db.run('UPDATE products SET stock_qty = ?, cost_price = ?, min_safety_stock = ? WHERE id = ?', [
          afterStock,
          nextCost,
          nextSafety,
          prod.id,
        ]);

        if (signedDelta !== 0) {
          await db.run(
            `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              generateBizNo('INV'),
              prod.id,
              prod.name,
              changeType || 'PURCHASE_IN',
              signedDelta,
              beforeStock,
              afterStock,
              nextCost,
              remark || (isIn ? '采购入库' : '库房出库核减'),
              operatorName || req.authUser?.name || '采购库管',
            ]
          );
        }

        return await db.get('SELECT * FROM products WHERE id = ?', [prod.id]);
      });

      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

// 提交库存盘点单并一键平账修正账面库存
adminRouter.post(
  '/inventory/stocktakes',
  requireStaffPermission('inventory', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const { scopeCategory, operatorName, remark, items } = req.body;
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: '盘点明细不能为空' });
      }

      const resolvedOperator = operatorName || req.authUser?.name || '库管主管';

      const created = await withTransaction(async () => {
        const stocktakeNo = generateBizNo('STK');
        let abnormalCount = 0;
        let diffAmountTotal = 0;

        const info = await db.run(
          `INSERT INTO stocktakes (stocktake_no, scope_category, total_sku_count, abnormal_sku_count, diff_amount_total, status, operator_name, remark)
           VALUES (?, ?, ?, 0, 0, 'COMPLETED', ?, ?)`,
          [stocktakeNo, scopeCategory || 'ALL', items.length, resolvedOperator, remark || '例行实物盘点平账']
        );

        const stocktakeId = Number(info.lastInsertRowid);

        for (const it of items) {
          const prod = await db.get<any>('SELECT * FROM products WHERE id = ?', [Number(it.productId)]);
          if (!prod) continue;
          const sysQty = Number(prod.stock_qty);
          const actQty = Math.max(0, Number(it.actualQty ?? sysQty));
          const diffQty = actQty - sysQty;
          const unitCost = Number(prod.cost_price || prod.price * 0.55);
          const diffAmt = Number((diffQty * unitCost).toFixed(2));

          await db.run(
            `INSERT INTO stocktake_items (
              stocktake_id, product_id, sku_code, product_name, category, unit,
              system_qty, actual_qty, diff_qty, unit_price, diff_amount, reason
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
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
              it.reason || (diffQty === 0 ? '账实相符' : diffQty > 0 ? '盘盈入账' : '盘亏核销'),
            ]
          );

          if (diffQty !== 0) {
            abnormalCount += 1;
            diffAmountTotal += diffAmt;
            await db.run('UPDATE products SET stock_qty = ? WHERE id = ?', [actQty, prod.id]);
            await db.run(
              `INSERT INTO inventory_logs (log_no, product_id, product_name, change_type, change_qty, stock_before, stock_after, unit_cost, remark, operator_name)
               VALUES (?, ?, ?, 'STOCKTAKE_ADJUST', ?, ?, ?, ?, ?, ?)`,
              [
                generateBizNo('INV'),
                prod.id,
                prod.name,
                diffQty,
                sysQty,
                actQty,
                unitCost,
                `盘点单 ${stocktakeNo} 平账修正（${it.reason || (diffQty > 0 ? '盘盈' : '盘亏')}）`,
                resolvedOperator,
              ]
            );
          }
        }

        await db.run('UPDATE stocktakes SET abnormal_sku_count = ?, diff_amount_total = ? WHERE id = ?', [
          abnormalCount,
          Number(diffAmountTotal.toFixed(2)),
          stocktakeId,
        ]);

        return await db.get('SELECT * FROM stocktakes WHERE id = ?', [stocktakeId]);
      });

      res.json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.get(
  '/inventory/stocktakes/:id',
  requireStaffPermission('inventory', 'custody', 'settings'),
  asyncRoute(async (req, res) => {
    const st = await db.get('SELECT * FROM stocktakes WHERE id = ?', [Number(req.params.id)]);
    if (!st) return res.status(404).json({ error: '盘点单不存在' });
    const items = await db.all('SELECT * FROM stocktake_items WHERE stocktake_id = ? ORDER BY id ASC', [
      Number(req.params.id),
    ]);
    res.json({ stocktake: st, items });
  })
);

/**
 * ==============================================================
 * 模块 5：线上储值意向单审核、收银日结交接班对账 & 沉睡贵宾关怀预警
 * ==============================================================
 */
adminRouter.get(
  '/recharge-requests',
  requireStaffPermission('dashboard', 'pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    const status = req.query.status ? String(req.query.status).toUpperCase() : null;
    const rows = status
      ? await db.all(
          `SELECT rr.*, m.name as member_name, m.member_no, m.phone_obfuscated
           FROM recharge_requests rr
           JOIN members m ON rr.member_id = m.id
           WHERE rr.status = ?
           ORDER BY rr.id DESC LIMIT 60`,
          [status]
        )
      : await db.all(
          `SELECT rr.*, m.name as member_name, m.member_no, m.phone_obfuscated
           FROM recharge_requests rr
           JOIN members m ON rr.member_id = m.id
           ORDER BY rr.id DESC LIMIT 60`
        );
    res.json(rows);
  })
);

adminRouter.post(
  '/recharge-requests/:id/confirm',
  requireStaffPermission('pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    try {
      const requestId = Number(req.params.id);
      const operatorName = req.body?.operatorName || req.authUser?.name || '财务收银';

      const result = await withTransaction(async () => {
        const reqRow = await db.get<any>('SELECT * FROM recharge_requests WHERE id = ? FOR UPDATE', [requestId]);
        if (!reqRow) throw new Error('储值申请单不存在');
        if (reqRow.status !== 'PENDING') throw new Error(`该申请单当前状态为 ${reqRow.status}，无法重复确认`);

        const lockRes = await db.run(
          "UPDATE recharge_requests SET status = 'CONFIRMED', operator_name = ?, confirmed_at = NOW() WHERE id = ? AND status = 'PENDING'",
          [operatorName, requestId]
        );
        if (lockRes.changes !== 1) throw new Error('该储值申请单已被并发核销');

        const rechargeRes = await rechargeMember({
          memberId: reqRow.member_id,
          principalAmount: Number(reqRow.principal_amount),
          campaignId: reqRow.campaign_id ? Number(reqRow.campaign_id) : undefined,
          paymentChannel: reqRow.payment_channel || 'WECHAT',
          operatorName,
          remark: `核销线上储值单 ${reqRow.request_no}`,
        });

        if (Number(reqRow.principal_amount) >= 50000 || rechargeRes.balancePrincipal >= 80000) {
          await db.run("UPDATE members SET level = 'BLACK' WHERE id = ?", [reqRow.member_id]);
        }

        await db.run(
          `INSERT INTO system_notifications (target_role, target_member_id, category, title, content, related_id)
           VALUES ('MEMBER', ?, 'RECHARGE_CONFIRMED', ?, ?, ?)`,
          [
            reqRow.member_id,
            `储值到账通知 · ¥${Number(reqRow.principal_amount).toLocaleString()}`,
            `您的线上储值单 ${reqRow.request_no} 已核对入账，当前可用储值余额 ¥${Number(
              rechargeRes.totalBalance
            ).toLocaleString()}。`,
            requestId,
          ]
        );

        return rechargeRes;
      });

      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.post(
  '/recharge-requests/:id/reject',
  requireStaffPermission('pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    const requestId = Number(req.params.id);
    const operatorName = req.body?.operatorName || req.authUser?.name || '财务收银';
    const reason = String(req.body?.reason || '未确认到对应收款');
    const upd = await db.run(
      "UPDATE recharge_requests SET status = 'REJECTED', operator_name = ?, remark = ? WHERE id = ? AND status = 'PENDING'",
      [operatorName, reason, requestId]
    );
    if (upd.changes !== 1) {
      return res.status(400).json({ error: '储值申请单不存在或已处理' });
    }
    res.json({ success: true });
  })
);

adminRouter.get(
  '/online-orders',
  requireStaffPermission('dashboard', 'pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    const status = req.query.status ? String(req.query.status).toUpperCase() : null;
    const rows = status
      ? await db.all<any>(
          `SELECT oo.*, m.name as member_name, m.member_no, m.phone_obfuscated
           FROM online_orders oo
           JOIN members m ON oo.member_id = m.id
           WHERE oo.status = ?
           ORDER BY oo.id DESC LIMIT 60`,
          [status]
        )
      : await db.all<any>(
          `SELECT oo.*, m.name as member_name, m.member_no, m.phone_obfuscated
           FROM online_orders oo
           JOIN members m ON oo.member_id = m.id
           ORDER BY oo.id DESC LIMIT 60`
        );
    const productRows = await db.all<any>('SELECT id, name, unit FROM products');
    const prodMap = new Map(productRows.map((p: any) => [Number(p.id), p]));
    res.json(
      rows.map((o: any) => ({
        ...o,
        items: JSON.parse(o.items_json || '[]').map((i: any) => ({
          ...i,
          productName: prodMap.get(Number(i.productId))?.name || `商品#${i.productId}`,
          unit: prodMap.get(Number(i.productId))?.unit || '件',
        })),
      }))
    );
  })
);

adminRouter.post(
  '/online-orders/:id/confirm',
  requireStaffPermission('pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const operatorName = req.body?.operatorName || req.authUser?.name || '财务收银';
      res.json(await confirmOnlineOrder(orderId, operatorName));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.post(
  '/online-orders/:id/reject',
  requireStaffPermission('pos', 'mobile_pos', 'members'),
  asyncRoute(async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      const operatorName = req.body?.operatorName || req.authUser?.name || '财务收银';
      const reason = String(req.body?.reason || '未确认到对应收款');
      res.json(await rejectOnlineOrder(orderId, operatorName, reason));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.get(
  '/shift-settlements/preview',
  requireStaffPermission('dashboard', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
    const date = req.query.date ? String(req.query.date) : undefined;
    res.json(await getShiftSettlementPreview(date));
  })
);

adminRouter.get(
  '/shift-settlements',
  requireStaffPermission('dashboard', 'pos', 'settings'),
  asyncRoute(async (_req, res) => {
    res.json(await listShiftSettlements());
  })
);

adminRouter.post(
  '/shift-settlements',
  requireStaffPermission('dashboard', 'pos', 'settings'),
  asyncRoute(async (req, res) => {
    try {
      const { shiftDate, remark } = req.body || {};
      const created = await createShiftSettlement({
        shiftDate,
        operatorName: req.authUser?.name || '财务主管',
        remark,
      });
      res.json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  })
);

adminRouter.get(
  '/care-alerts',
  requireStaffPermission('dashboard', 'members', 'custody'),
  asyncRoute(async (req, res) => {
    const days = req.query.days ? Number(req.query.days) : 30;
    res.json(await getMemberCareAlerts(days));
  })
);
