import { db } from './database';

/**
 * 初始化全部核心数据库表结构（SQLite 标准语法，字段完全兼容 MySQL 8.0 迁移）
 */
export function initSchema(): void {
  db.exec(`
    -- 1. 管理员与会所多级角色员工表（支持董事长、财务、采购、收银、客户经理等）
    CREATE TABLE IF NOT EXISTS staff_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      super_decrypt_pwd_hash TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 2. 会员主表（含防翘客混淆手机号、支付密码、一级推荐关系与全链路族谱、饮食禁忌档案、白名单挂账额度）
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_no TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone_obfuscated TEXT NOT NULL UNIQUE, -- 算法混淆后11位手机号(前3后3保留，中间5位可逆乱序偏移)
      phone_hash TEXT NOT NULL UNIQUE,       -- 真实手机号 HMAC-SHA256 哈希，用于O(1)精准检索
      phone_last3 TEXT NOT NULL,             -- 尾号3位索引，便于到店口头快速核实
      avatar TEXT DEFAULT '',
      level TEXT NOT NULL DEFAULT 'GOLD' CHECK (level IN ('NORMAL', 'GOLD', 'BLACK')),
      wx_openid TEXT,
      wx_unionid TEXT,
      ali_user_id TEXT,
      pay_password_hash TEXT NOT NULL,       -- 6位独立支付密码哈希
      pay_password_salt TEXT NOT NULL,
      pay_pwd_fail_count INTEGER NOT NULL DEFAULT 0,
      dietary_preferences TEXT NOT NULL DEFAULT '{"tags":[],"notes":""}', -- 常客饮食禁忌JSON
      referrer_id INTEGER REFERENCES members(id), -- 一级直接推荐人ID
      referrer_path TEXT NOT NULL DEFAULT '/',    -- 全链路族谱路径 (如 /1/2/5/)，仅后台分析可见
      balance_principal REAL NOT NULL DEFAULT 0,  -- 本金余额
      balance_bonus REAL NOT NULL DEFAULT 0,      -- 赠送金余额
      points_balance INTEGER NOT NULL DEFAULT 0,  -- 当前可用积分
      points_total_earned INTEGER NOT NULL DEFAULT 0,
      credit_limit REAL NOT NULL DEFAULT 0,       -- VIP白名单签单挂账授信额度
      credit_used REAL NOT NULL DEFAULT 0,        -- 当前已挂账未结金额
      tags TEXT NOT NULL DEFAULT '[]',            -- 喜好标签 (如 ["普洱","威士忌","高希霸"])
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_members_referrer ON members(referrer_id);
    CREATE INDEX IF NOT EXISTS idx_members_last3 ON members(phone_last3);

    -- 3. 储值资金流水表
    CREATE TABLE IF NOT EXISTS wallet_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id),
      type TEXT NOT NULL CHECK (type IN ('RECHARGE', 'CONSUME', 'TRANSFER_OUT', 'TRANSFER_IN', 'DEPOSIT_FREEZE', 'DEPOSIT_UNFREEZE', 'DEPOSIT_FORFEIT', 'CREDIT_SETTLE', 'REFUND', 'ADJUST')),
      principal_change REAL NOT NULL DEFAULT 0,
      bonus_change REAL NOT NULL DEFAULT 0,
      balance_after REAL NOT NULL,
      related_order_id INTEGER,
      related_transfer_id INTEGER,
      payment_channel TEXT NOT NULL DEFAULT 'BALANCE',
      operator_name TEXT NOT NULL DEFAULT 'SYSTEM',
      remark TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 4. 积分明细与严格一级推荐返利表
    CREATE TABLE IF NOT EXISTS points_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id),
      source_member_id INTEGER REFERENCES members(id), -- 若为推荐返利，记录被推荐消费人
      referral_level INTEGER NOT NULL DEFAULT 0,       -- 0=本人消费获积分，1=直接推荐(一级)获积分
      type TEXT NOT NULL CHECK (type IN ('EARN_CONSUME', 'EARN_RECHARGE', 'EARN_REFERRAL_L1', 'REDEEM_ORDER', 'REDEEM_GOODS', 'REVOKE')),
      points_change INTEGER NOT NULL,
      points_after INTEGER NOT NULL,
      base_amount REAL NOT NULL DEFAULT 0,
      ratio_applied REAL NOT NULL DEFAULT 0,
      related_order_id INTEGER,
      remark TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 5. 推荐积分规则配置表（严格仅保留本人与一级直推返点率）
    CREATE TABLE IF NOT EXISTS referral_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_code TEXT NOT NULL UNIQUE,
      trigger_stage TEXT NOT NULL DEFAULT 'ON_CONSUME' CHECK (trigger_stage IN ('ON_CONSUME', 'ON_RECHARGE', 'BOTH')),
      category_scope TEXT NOT NULL CHECK (category_scope IN ('TEA', 'WINE', 'CIGAR', 'DINING', 'MAHJONG', 'RECHARGE', 'ALL')),
      self_ratio REAL NOT NULL DEFAULT 0.01,    -- 本人消费积分比例 (1元=self_ratio*100? 此处按金额*ratio直接得出积分数, 如0.1表示1000元得100积分, 或1.0表示1:1)
      level1_ratio REAL NOT NULL DEFAULT 0.05,  -- 一级推荐人获积分比例
      points_to_rmb_rate REAL NOT NULL DEFAULT 1.0, -- 1积分抵扣多少元 (默认1积分=1元，方便直观理解；也可配0.1)
      max_deduct_percent REAL NOT NULL DEFAULT 1.0, -- 单笔订单最多可积分抵扣比例
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 6. 会所场地资源表（1号餐饮+棋牌综合包厢，2号独立棋牌室）
    CREATE TABLE IF NOT EXISTS venues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      has_dining_table INTEGER NOT NULL DEFAULT 0,
      has_mahjong_table INTEGER NOT NULL DEFAULT 1,
      min_advance_days_for_dining INTEGER NOT NULL DEFAULT 1,
      package_price REAL NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'AVAILABLE'
    );

    -- 7. 场地预订排期表（含餐饮提前1天限制、餐麻互斥锁房、饮食禁忌、定金）
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_no TEXT NOT NULL UNIQUE,
      member_id INTEGER NOT NULL REFERENCES members(id),
      venue_id INTEGER NOT NULL REFERENCES venues(id),
      service_type TEXT NOT NULL CHECK (service_type IN ('DINING_WITH_MAHJONG', 'DINING_ONLY', 'MAHJONG_ONLY')),
      booking_date TEXT NOT NULL, -- YYYY-MM-DD
      time_slot TEXT NOT NULL CHECK (time_slot IN ('LUNCH', 'DINNER', 'FULL_DAY')),
      locks_dining INTEGER NOT NULL DEFAULT 0,
      locks_mahjong INTEGER NOT NULL DEFAULT 1,
      guest_count INTEGER NOT NULL DEFAULT 2,
      dietary_tags TEXT NOT NULL DEFAULT '[]', -- 饮食禁忌多选标签 JSON
      dietary_notes TEXT NOT NULL DEFAULT '',  -- 饮食禁忌详细备注
      pre_prepare_items TEXT NOT NULL DEFAULT '[]', -- 提前准备的存酒/存茶/雪茄列表 JSON
      deposit_amount REAL NOT NULL DEFAULT 0,  -- 预订定金
      deposit_status TEXT NOT NULL DEFAULT 'NONE' CHECK (deposit_status IN ('NONE', 'FROZEN', 'REFUNDED', 'FORFEITED', 'APPLIED')),
      is_butler_override INTEGER NOT NULL DEFAULT 0, -- 是否管家特批当日订餐
      status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(booking_date, time_slot, status);

    -- 8. 餐饮满座候补排队表
    CREATE TABLE IF NOT EXISTS booking_waitlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id),
      target_date TEXT NOT NULL,
      time_slot TEXT NOT NULL CHECK (time_slot IN ('LUNCH', 'DINNER', 'FULL_DAY')),
      guest_count INTEGER NOT NULL DEFAULT 6,
      dietary_tags TEXT NOT NULL DEFAULT '[]',
      dietary_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'NOTIFIED', 'CONVERTED', 'CANCELLED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 9. 商品与服务目录表（茶、酒、雪茄、餐饮、棋牌、积分兑换品）
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku_code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL CHECK (category IN ('TEA', 'WINE', 'CIGAR', 'DINING', 'MAHJONG', 'GIFT')),
      sub_category TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      vintage_or_origin TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '份',
      price REAL NOT NULL DEFAULT 0,
      points_price INTEGER DEFAULT NULL,
      stock_qty INTEGER NOT NULL DEFAULT 999,
      support_custody INTEGER NOT NULL DEFAULT 0, -- 是否支持存酒存茶或雪茄寄养
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ACTIVE'
    );

    -- 10. 消费订单主表（关联动态码二次验证、一级推荐人快照、签单挂账状态）
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT NOT NULL UNIQUE,
      member_id INTEGER NOT NULL REFERENCES members(id),
      verification_id INTEGER,
      referrer_id_snapshot INTEGER, -- 下单时直接推荐人快照
      booking_id INTEGER REFERENCES bookings(id),
      order_type TEXT NOT NULL CHECK (order_type IN ('POS_CONSUME', 'PRODUCT_BUY', 'POINTS_EXCHANGE')),
      total_amount REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      points_used INTEGER NOT NULL DEFAULT 0,
      points_deduct_amount REAL NOT NULL DEFAULT 0,
      balance_paid_amount REAL NOT NULL DEFAULT 0,
      cash_paid_amount REAL NOT NULL DEFAULT 0,
      credit_tab_amount REAL NOT NULL DEFAULT 0, -- 白名单签单挂账金额
      pay_channel TEXT NOT NULL DEFAULT 'BALANCE' CHECK (pay_channel IN ('BALANCE', 'WECHAT', 'ALIPAY', 'CASH', 'CREDIT_TAB', 'POINTS', 'MIXED')),
      pay_status TEXT NOT NULL DEFAULT 'PAID' CHECK (pay_status IN ('PENDING_VERIFY', 'PAID', 'CREDIT_UNPAID', 'REFUNDED')),
      operator_name TEXT NOT NULL DEFAULT '管家前台',
      remark TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 11. 订单明细与酒茶追踪表
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      member_id INTEGER NOT NULL REFERENCES members(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL,
      subtotal_amount REAL NOT NULL,
      consume_mode TEXT NOT NULL DEFAULT 'IN_STORE' CHECK (consume_mode IN ('IN_STORE', 'TAKEAWAY', 'INTO_CUSTODY')),
      earned_self_points INTEGER NOT NULL DEFAULT 0,
      earned_l1_points INTEGER NOT NULL DEFAULT 0
    );

    -- 12. 存酒/存茶寄存主表
    CREATE TABLE IF NOT EXISTS custody_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      custody_no TEXT NOT NULL UNIQUE,
      member_id INTEGER NOT NULL REFERENCES members(id),
      order_item_id INTEGER REFERENCES order_items(id),
      item_type TEXT NOT NULL CHECK (item_type IN ('WINE', 'TEA')),
      item_name TEXT NOT NULL,
      vintage_spec TEXT NOT NULL DEFAULT '',
      cabinet_location TEXT NOT NULL DEFAULT '酒窖A区-待分配',
      initial_qty REAL NOT NULL,
      remaining_qty REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT '瓶',
      expire_date TEXT, -- 最佳赏味/保管到期日 YYYY-MM-DD
      photos TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'STORED' CHECK (status IN ('STORED', 'USED_UP', 'TRANSFERRED', 'EXPIRED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 13. 存酒/存茶取用核销实拍流水表
    CREATE TABLE IF NOT EXISTS custody_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      custody_id INTEGER NOT NULL REFERENCES custody_items(id),
      member_id INTEGER NOT NULL REFERENCES members(id),
      action_type TEXT NOT NULL CHECK (action_type IN ('DEPOSIT', 'TAKE_IN_STORE', 'TAKE_AWAY', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUST')),
      change_qty REAL NOT NULL,
      remaining_after REAL NOT NULL,
      booking_id INTEGER,
      operator_name TEXT NOT NULL DEFAULT '酒窖管家',
      proof_photo TEXT NOT NULL DEFAULT '',
      remark TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 14. 雪茄专属寄养主表
    CREATE TABLE IF NOT EXISTS cigar_custodies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      custody_no TEXT NOT NULL UNIQUE,
      member_id INTEGER NOT NULL REFERENCES members(id),
      order_item_id INTEGER REFERENCES order_items(id),
      cigar_name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      vitola_spec TEXT NOT NULL DEFAULT '',
      humidor_code TEXT NOT NULL DEFAULT '1号西班牙雪松恒温柜',
      slot_no TEXT NOT NULL DEFAULT 'VIP-01',
      initial_count INTEGER NOT NULL,
      remaining_count INTEGER NOT NULL,
      checkin_date TEXT NOT NULL,
      current_temp REAL NOT NULL DEFAULT 18.5,
      current_humidity REAL NOT NULL DEFAULT 68.0,
      expire_date TEXT,
      care_status TEXT NOT NULL DEFAULT 'AGING' CHECK (care_status IN ('AGING', 'READY', 'FINISHED', 'TRANSFERRED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 15. 雪茄养护巡检与取用记录表
    CREATE TABLE IF NOT EXISTS cigar_care_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cigar_custody_id INTEGER NOT NULL REFERENCES cigar_custodies(id),
      member_id INTEGER NOT NULL REFERENCES members(id),
      log_type TEXT NOT NULL CHECK (log_type IN ('CHECKIN', 'CARE_INSPECT', 'TASTING_USE', 'TAKEAWAY', 'TRANSFER_OUT', 'TRANSFER_IN')),
      change_count INTEGER NOT NULL DEFAULT 0,
      remaining_count INTEGER NOT NULL,
      temperature REAL NOT NULL DEFAULT 18.5,
      humidity REAL NOT NULL DEFAULT 68.0,
      condition_note TEXT NOT NULL DEFAULT '',
      photos TEXT NOT NULL DEFAULT '[]',
      operator_name TEXT NOT NULL DEFAULT '雪茄侍酒师',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 16. 雪茄品鉴手账表
    CREATE TABLE IF NOT EXISTS cigar_tasting_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id),
      cigar_custody_id INTEGER REFERENCES cigar_custodies(id),
      cigar_name TEXT NOT NULL,
      tasting_date TEXT NOT NULL,
      cut_type TEXT NOT NULL DEFAULT '平剪',
      draw_rating INTEGER NOT NULL DEFAULT 5,
      flavor_tags TEXT NOT NULL DEFAULT '[]',
      pairing_drink TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 5,
      review_content TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 17. 会员资产转赠与过户总表（余额/存酒存茶/寄养雪茄）
    CREATE TABLE IF NOT EXISTS asset_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transfer_no TEXT NOT NULL UNIQUE,
      sender_id INTEGER NOT NULL REFERENCES members(id),
      receiver_id INTEGER NOT NULL REFERENCES members(id),
      asset_type TEXT NOT NULL CHECK (asset_type IN ('BALANCE', 'WINE_TEA', 'CIGAR')),
      source_asset_id INTEGER,
      new_asset_id INTEGER,
      transfer_value REAL NOT NULL, -- 余额为人民币金额，存酒存茶为数量，雪茄为支数
      asset_summary TEXT NOT NULL DEFAULT '',
      greeting_message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'SUCCESS' CHECK (status IN ('SUCCESS', 'CANCELLED')),
      verified_by_pwd INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 18. 动态会员码与支付二次密码验证流表
    CREATE TABLE IF NOT EXISTS payment_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      member_id INTEGER NOT NULL REFERENCES members(id),
      expire_at TEXT NOT NULL,
      verify_mode TEXT NOT NULL DEFAULT 'MOBILE_POPUP' CHECK (verify_mode IN ('MOBILE_POPUP', 'POS_KEYPAD')),
      order_payload TEXT, -- 待确认消费的JSON明细与金额
      order_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SCANNED', 'CONFIRMED', 'EXPIRED', 'FAILED', 'CANCELLED')),
      fail_reason TEXT DEFAULT '',
      confirmed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 19. 敏感操作安全审计日志表
    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      operator_name TEXT NOT NULL,
      operator_role TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_member_id INTEGER,
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 20. 会所品牌与店名自定义配置表（店名、英文副标、Logo、欢迎辞、营业时间）
    CREATE TABLE IF NOT EXISTS club_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      club_name TEXT NOT NULL DEFAULT '瀾庭',
      club_full_name TEXT NOT NULL DEFAULT '澜庭雅集 · 私密会所',
      club_subtitle TEXT NOT NULL DEFAULT 'LANTING PRIVATE CLUB',
      logo_text TEXT NOT NULL DEFAULT '瀾',
      logo_url TEXT NOT NULL DEFAULT '',
      hero_badge TEXT NOT NULL DEFAULT '岁时雅集',
      hero_title TEXT NOT NULL DEFAULT '大隐于市 · 盛筵待知音',
      hero_desc TEXT NOT NULL DEFAULT '一席私宴须隔日而备，两局手谈伴古树茶香。名庄佳酿与古巴雪茄皆由专属执事为您恒温侍奉。',
      open_hours TEXT NOT NULL DEFAULT '11:00 - 23:30',
      contact_phone TEXT NOT NULL DEFAULT '021-68889999',
      club_address TEXT NOT NULL DEFAULT '上海市黄浦区外滩源隐奢私宅壹号院',
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 21. 多级管理角色与权限矩阵配置表（财务、采购、收银、客户经理、超管等）
    CREATE TABLE IF NOT EXISTS role_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_code TEXT NOT NULL UNIQUE,
      role_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      permissions TEXT NOT NULL DEFAULT '[]', -- JSON 权限码列表
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 22. 营销活动管理表（支持配置赠送现金礼金、赠送积分、赠送实物礼品/藏品）
    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      campaign_type TEXT NOT NULL DEFAULT 'RECHARGE_PROMO', -- RECHARGE_PROMO / CONSUME_GIFT / NEW_MEMBER / FESTIVAL
      threshold_amount REAL NOT NULL DEFAULT 0, -- 触发门槛金额(元)
      bonus_cash REAL NOT NULL DEFAULT 0,       -- 赠送储值礼金(元)
      bonus_points INTEGER NOT NULL DEFAULT 0,  -- 赠送礼遇积分
      gift_product_id INTEGER,                  -- 赠送实物礼品关联商品ID(可为空)
      gift_name TEXT NOT NULL DEFAULT '',       -- 赠送礼品名称
      gift_qty INTEGER NOT NULL DEFAULT 0,      -- 赠送礼品数量
      badge_text TEXT NOT NULL DEFAULT '',      -- 活动角标(如：晋升黑金 / 雅集甄选)
      description TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL DEFAULT '2026-01-01',
      end_date TEXT NOT NULL DEFAULT '2027-12-31',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 23. 库存出入库变动流水表
    CREATE TABLE IF NOT EXISTS inventory_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_no TEXT NOT NULL UNIQUE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      change_type TEXT NOT NULL, -- PURCHASE_IN / SALE_OUT / GIFT_OUT / LOSS_OUT / STOCKTAKE_ADJUST
      change_qty INTEGER NOT NULL,
      stock_before INTEGER NOT NULL,
      stock_after INTEGER NOT NULL,
      unit_cost REAL NOT NULL DEFAULT 0,
      remark TEXT NOT NULL DEFAULT '',
      operator_name TEXT NOT NULL DEFAULT '采购库管',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 24. 库存盘点单主表
    CREATE TABLE IF NOT EXISTS stocktakes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stocktake_no TEXT NOT NULL UNIQUE,
      scope_category TEXT NOT NULL DEFAULT 'ALL',
      total_sku_count INTEGER NOT NULL DEFAULT 0,
      abnormal_sku_count INTEGER NOT NULL DEFAULT 0,
      diff_amount_total REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'COMPLETED',
      operator_name TEXT NOT NULL DEFAULT '库管主管',
      remark TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 25. 库存盘点单明细表
    CREATE TABLE IF NOT EXISTS stocktake_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stocktake_id INTEGER NOT NULL REFERENCES stocktakes(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      sku_code TEXT NOT NULL,
      product_name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      system_qty INTEGER NOT NULL,
      actual_qty INTEGER NOT NULL,
      diff_qty INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      diff_amount REAL NOT NULL,
      reason TEXT NOT NULL DEFAULT ''
    );

    -- 26. 短信网关安全投递审计日志表（仅存掩码与混淆码，绝不留存真实明文手机号）
    CREATE TABLE IF NOT EXISTS sms_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_no TEXT NOT NULL UNIQUE,
      template_code TEXT NOT NULL,
      scene_label TEXT NOT NULL DEFAULT '',
      masked_target TEXT NOT NULL,
      obfuscated_target TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      provider_mode TEXT NOT NULL DEFAULT 'SIMULATED',
      status TEXT NOT NULL DEFAULT 'SENT',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- 27. 会所自动推送通知消息表（预订提醒、后厨忌口推送、候补释放通知等）
    CREATE TABLE IF NOT EXISTS system_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_role TEXT NOT NULL DEFAULT 'STAFF', -- STAFF / MEMBER
      target_member_id INTEGER,
      category TEXT NOT NULL, -- BOOKING_CREATED / BOOKING_CANCELLED / WAITLIST_AVAILABLE
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      related_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);

  // 平滑迁移旧版带有窄 CHECK 约束的 staff_users 与 security_audit_logs 表，以及补充 products 库存预警字段
  const staffTableSql = (
    db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='staff_users'").get() as any
  )?.sql || '';
  if (staffTableSql.includes('CHECK')) {
    db.exec(`
      ALTER TABLE staff_users RENAME TO staff_users_old;
      CREATE TABLE staff_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        super_decrypt_pwd_hash TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      INSERT INTO staff_users SELECT * FROM staff_users_old;
      DROP TABLE staff_users_old;
    `);
  }

  const auditTableSql = (
    db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='security_audit_logs'").get() as any
  )?.sql || '';
  if (auditTableSql.includes('CHECK')) {
    db.exec(`
      ALTER TABLE security_audit_logs RENAME TO security_audit_logs_old;
      CREATE TABLE security_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operator_name TEXT NOT NULL,
        operator_role TEXT NOT NULL,
        action_type TEXT NOT NULL,
        target_member_id INTEGER,
        ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      INSERT INTO security_audit_logs SELECT * FROM security_audit_logs_old;
      DROP TABLE security_audit_logs_old;
    `);
  }

  const prodCols = db.prepare('PRAGMA table_info(products)').all() as any[];
  if (!prodCols.some((c) => c.name === 'cost_price')) {
    db.exec('ALTER TABLE products ADD COLUMN cost_price REAL NOT NULL DEFAULT 0;');
  }
  if (!prodCols.some((c) => c.name === 'min_safety_stock')) {
    db.exec('ALTER TABLE products ADD COLUMN min_safety_stock INTEGER NOT NULL DEFAULT 10;');
  }
}
