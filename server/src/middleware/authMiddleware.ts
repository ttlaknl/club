import { Request, Response, NextFunction } from 'express';
import { db } from '../db/database';
import { AuthPayload, verifyAuthToken } from '../utils/security';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthPayload & {
        staffRole?: string;
        permissions?: string[];
      };
    }
  }
}

export function parseRequestAuth(req: Request): (AuthPayload & { staffRole?: string; permissions?: string[] }) | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const payload = verifyAuthToken(token);
    if (payload.role === 'STAFF' || payload.role === 'SUPER_ADMIN') {
      const staff = db
        .prepare('SELECT id, username, name, role, is_active FROM staff_users WHERE id = ?')
        .get(payload.id) as any;
      if (!staff || !staff.is_active) {
        return null;
      }
      const roleRow = db
        .prepare('SELECT permissions FROM role_configs WHERE role_code = ?')
        .get(staff.role) as any;
      const perms: string[] = roleRow ? JSON.parse(roleRow.permissions || '[]') : [];
      return {
        ...payload,
        role: staff.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'STAFF',
        name: staff.name,
        staffRole: staff.role,
        permissions: perms,
      };
    } else if (payload.role === 'MEMBER') {
      const member = db.prepare('SELECT id, name, status FROM members WHERE id = ?').get(payload.id) as any;
      if (!member || member.status === 'FROZEN') {
        return null;
      }
      return {
        ...payload,
        name: member.name,
      };
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * 要求已登录（会员或后台员工均可）
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = parseRequestAuth(req);
  if (!user) {
    return res.status(401).json({ error: '登录凭证已过期或未登录，请重新登录' });
  }
  req.authUser = user;
  next();
}

/**
 * 要求会员本人或后台授权员工访问
 */
export function requireMemberSelfOrStaff(req: Request, res: Response, next: NextFunction) {
  const user = parseRequestAuth(req);
  if (!user) {
    return res.status(401).json({ error: '请先登录会籍账号' });
  }
  const targetMemberId = Number(req.params.id);
  if (user.role === 'MEMBER' && user.id !== targetMemberId) {
    return res.status(403).json({ error: '无权访问其他会员的私密档案' });
  }
  req.authUser = user;
  next();
}

/**
 * 要求后台员工登录并具备指定模块权限之一（SUPER_ADMIN 拥有全部权限）
 */
export function requireStaffPermission(...requiredPerms: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = parseRequestAuth(req);
    if (!user || (user.role !== 'STAFF' && user.role !== 'SUPER_ADMIN')) {
      return res.status(401).json({ error: '请使用会所管理后台账号登录' });
    }
    req.authUser = user;
    if (user.role === 'SUPER_ADMIN' || user.staffRole === 'SUPER_ADMIN') {
      return next();
    }
    if (requiredPerms.length > 0) {
      const userPerms = user.permissions || [];
      const hasPerm = requiredPerms.some((p) => userPerms.includes(p));
      if (!hasPerm) {
        return res.status(403).json({
          error: `当前岗位权限不足（需具备 [${requiredPerms.join(' / ')}] 模块权限）`,
        });
      }
    }
    next();
  };
}

/**
 * 允许会员本人操作，或具备对应模块权限的后台员工操作
 */
export function requireMemberOrStaffPermission(...requiredPerms: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = parseRequestAuth(req);
    if (!user) {
      return res.status(401).json({ error: '登录凭证已过期或未登录，请重新登录' });
    }
    req.authUser = user;
    if (user.role === 'MEMBER' || user.role === 'SUPER_ADMIN' || user.staffRole === 'SUPER_ADMIN') {
      return next();
    }
    if (requiredPerms.length > 0) {
      const userPerms = user.permissions || [];
      const hasPerm = requiredPerms.some((p) => userPerms.includes(p));
      if (!hasPerm) {
        return res.status(403).json({
          error: `当前岗位权限不足（需具备 [${requiredPerms.join(' / ')}] 模块权限）`,
        });
      }
    }
    next();
  };
}
