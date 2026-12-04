import { db } from './database';

/**
 * 初始化全部 28 张核心 MySQL 8.x 数据库表结构（InnoDB + utf8mb4）
 */
export async function initSchema(): Promise<void> {
  await db.exec(`
    -- 1. 管理员与会所多级角色员工表
    CREATE TABLE IF NOT EXISTS staff_users (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(64) NOT NULL UNIQUE,
      password_hash VARCHAR(128) NOT NULL,
      name VARCHAR(64) NOT NULL,
      role VARCHAR(64) NOT NULL,
      super_decrypt_pwd_hash VARCHAR(128) NULL,
      is_active TINYINT NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 2. 会员主表（含防翘客混淆手机号、支付密码、一级推荐关系与全链路族谱、饮食禁忌档案、白名单挂账额度）
    CREATE TABLE IF NOT EXISTS members (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      member_no VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(128) NOT NULL,
      phone_obfuscated VARCHAR(32) NOT NULL UNIQUE,
      phone_hash VARCHAR(128) NOT NULL UNIQUE,
      phone_last3 VARCHAR(8) NOT NULL,
      avatar VARCHAR(512) NOT NULL DEFAULT '',
      level VARCHAR(32) NOT NULL DEFAULT 'GOLD',
      status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
      wx_openid VARCHAR(128) NULL,
      wx_unionid VARCHAR(128) NULL,
      ali_user_id VARCHAR(128) NULL,
      pay_password_hash VARCHAR(128) NOT NULL,
      pay_password_salt VARCHAR(64) NOT NULL,
      pay_pwd_fail_count INT NOT NULL DEFAULT 0,
      dietary_preferences VARCHAR(2000) NOT NULL DEFAULT '{"tags":[],"notes":""}',
      referrer_id INT NULL,
      referrer_path VARCHAR(512) NOT NULL DEFAULT '/',
      balance_principal DOUBLE NOT NULL DEFAULT 0,
      balance_bonus DOUBLE NOT NULL DEFAULT 0,
      points_balance INT NOT NULL DEFAULT 0,
      points_total_earned INT NOT NULL DEFAULT 0,
      credit_limit DOUBLE NOT NULL DEFAULT 0,
      credit_used DOUBLE NOT NULL DEFAULT 0,
      tags VARCHAR(1000) NOT NULL DEFAULT '[]',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_members_referrer (referrer_id),
      INDEX idx_members_last3 (phone_last3),
      CONSTRAINT fk_members_referrer FOREIGN KEY (referrer_id) REFERENCES members(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 3. 储值资金流水表
    CREATE TABLE IF NOT EXISTS wallet_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      member_id INT NOT NULL,
      type VARCHAR(32) NOT NULL,
      principal_change DOUBLE NOT NULL DEFAULT 0,
      bonus_change DOUBLE NOT NULL DEFAULT 0,
      balance_after DOUBLE NOT NULL,
      related_order_id INT NULL,
      related_transfer_id INT NULL,
      payment_channel VARCHAR(32) NOT NULL DEFAULT 'BALANCE',
      operator_name VARCHAR(64) NOT NULL DEFAULT 'SYSTEM',
      remark VARCHAR(512) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_wallet_member (member_id),
      CONSTRAINT fk_wallet_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 4. 积分明细与严格一级推荐返利表
    CREATE TABLE IF NOT EXISTS points_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      member_id INT NOT NULL,
      source_member_id INT NULL,
      referral_level INT NOT NULL DEFAULT 0,
      type VARCHAR(32) NOT NULL,
      points_change INT NOT NULL,
      points_after INT NOT NULL,
      base_amount DOUBLE NOT NULL DEFAULT 0,
      ratio_applied DOUBLE NOT NULL DEFAULT 0,
      related_order_id INT NULL,
      remark VARCHAR(512) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_points_member (member_id),
      INDEX idx_points_order (related_order_id),
      CONSTRAINT fk_points_member FOREIGN KEY (member_id) REFERENCES members(id),
      CONSTRAINT fk_points_source FOREIGN KEY (source_member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 5. 推荐积分规则配置表
    CREATE TABLE IF NOT EXISTS referral_configs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      rule_code VARCHAR(64) NOT NULL UNIQUE,
      trigger_stage VARCHAR(32) NOT NULL DEFAULT 'ON_CONSUME',
      category_scope VARCHAR(32) NOT NULL,
      self_ratio DOUBLE NOT NULL DEFAULT 0.01,
      level1_ratio DOUBLE NOT NULL DEFAULT 0.05,
      points_to_rmb_rate DOUBLE NOT NULL DEFAULT 1.0,
      max_deduct_percent DOUBLE NOT NULL DEFAULT 1.0,
      is_active TINYINT NOT NULL DEFAULT 1,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 6. 会所房间/包厢资源表
    CREATE TABLE IF NOT EXISTS venues (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(128) NOT NULL,
      has_dining_table TINYINT NOT NULL DEFAULT 0,
      has_mahjong_table TINYINT NOT NULL DEFAULT 1,
      min_advance_days_for_dining INT NOT NULL DEFAULT 1,
      max_guests INT NOT NULL DEFAULT 10,
      package_price DOUBLE NOT NULL DEFAULT 0,
      description VARCHAR(1000) NOT NULL DEFAULT '',
      sort_order INT NOT NULL DEFAULT 0,
      status VARCHAR(32) NOT NULL DEFAULT 'AVAILABLE'
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 7. 场地预订排期表
    CREATE TABLE IF NOT EXISTS bookings (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      booking_no VARCHAR(64) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      venue_id INT NOT NULL,
      service_type VARCHAR(32) NOT NULL,
      booking_date VARCHAR(16) NOT NULL,
      time_slot VARCHAR(32) NOT NULL,
      locks_dining TINYINT NOT NULL DEFAULT 0,
      locks_mahjong TINYINT NOT NULL DEFAULT 1,
      guest_count INT NOT NULL DEFAULT 2,
      dietary_tags VARCHAR(1000) NOT NULL DEFAULT '[]',
      dietary_notes VARCHAR(1000) NOT NULL DEFAULT '',
      pre_prepare_items VARCHAR(1000) NOT NULL DEFAULT '[]',
      deposit_amount DOUBLE NOT NULL DEFAULT 0,
      deposit_status VARCHAR(32) NOT NULL DEFAULT 'NONE',
      is_butler_override TINYINT NOT NULL DEFAULT 0,
      status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_bookings_date (booking_date, time_slot, status),
      CONSTRAINT fk_bookings_member FOREIGN KEY (member_id) REFERENCES members(id),
      CONSTRAINT fk_bookings_venue FOREIGN KEY (venue_id) REFERENCES venues(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 8. 餐饮满座候补排队表
    CREATE TABLE IF NOT EXISTS booking_waitlists (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      member_id INT NOT NULL,
      target_date VARCHAR(16) NOT NULL,
      time_slot VARCHAR(32) NOT NULL,
      guest_count INT NOT NULL DEFAULT 6,
      dietary_tags VARCHAR(1000) NOT NULL DEFAULT '[]',
      dietary_notes VARCHAR(1000) NOT NULL DEFAULT '',
      status VARCHAR(32) NOT NULL DEFAULT 'WAITING',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_waitlist_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 9. 商品与服务目录表
    CREATE TABLE IF NOT EXISTS products (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      sku_code VARCHAR(64) NOT NULL UNIQUE,
      category VARCHAR(32) NOT NULL,
      sub_category VARCHAR(64) NOT NULL DEFAULT '',
      name VARCHAR(128) NOT NULL,
      vintage_or_origin VARCHAR(128) NOT NULL DEFAULT '',
      unit VARCHAR(32) NOT NULL DEFAULT '份',
      price DOUBLE NOT NULL DEFAULT 0,
      cost_price DOUBLE NOT NULL DEFAULT 0,
      min_safety_stock INT NOT NULL DEFAULT 10,
      points_price INT NULL DEFAULT NULL,
      stock_qty INT NOT NULL DEFAULT 999,
      support_custody TINYINT NOT NULL DEFAULT 0,
      description VARCHAR(1000) NOT NULL DEFAULT '',
      status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 10. 消费订单主表
    CREATE TABLE IF NOT EXISTS orders (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      order_no VARCHAR(64) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      verification_id INT NULL,
      referrer_id_snapshot INT NULL,
      booking_id INT NULL,
      order_type VARCHAR(32) NOT NULL,
      total_amount DOUBLE NOT NULL DEFAULT 0,
      discount_amount DOUBLE NOT NULL DEFAULT 0,
      points_used INT NOT NULL DEFAULT 0,
      points_deduct_amount DOUBLE NOT NULL DEFAULT 0,
      balance_paid_amount DOUBLE NOT NULL DEFAULT 0,
      cash_paid_amount DOUBLE NOT NULL DEFAULT 0,
      credit_tab_amount DOUBLE NOT NULL DEFAULT 0,
      pay_channel VARCHAR(32) NOT NULL DEFAULT 'BALANCE',
      pay_status VARCHAR(32) NOT NULL DEFAULT 'PAID',
      operator_name VARCHAR(64) NOT NULL DEFAULT '管家前台',
      remark VARCHAR(1000) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_orders_member FOREIGN KEY (member_id) REFERENCES members(id),
      CONSTRAINT fk_orders_booking FOREIGN KEY (booking_id) REFERENCES bookings(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 11. 订单明细与酒茶追踪表
    CREATE TABLE IF NOT EXISTS order_items (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      member_id INT NOT NULL,
      product_id INT NOT NULL,
      product_name VARCHAR(128) NOT NULL,
      category VARCHAR(32) NOT NULL,
      quantity INT NOT NULL DEFAULT 1,
      unit_price DOUBLE NOT NULL,
      subtotal_amount DOUBLE NOT NULL,
      consume_mode VARCHAR(32) NOT NULL DEFAULT 'IN_STORE',
      earned_self_points INT NOT NULL DEFAULT 0,
      earned_l1_points INT NOT NULL DEFAULT 0,
      CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id),
      CONSTRAINT fk_order_items_member FOREIGN KEY (member_id) REFERENCES members(id),
      CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 12. 存酒/存茶寄存主表
    CREATE TABLE IF NOT EXISTS custody_items (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      custody_no VARCHAR(64) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      order_item_id INT NULL,
      item_type VARCHAR(32) NOT NULL,
      item_name VARCHAR(128) NOT NULL,
      vintage_spec VARCHAR(128) NOT NULL DEFAULT '',
      cabinet_location VARCHAR(128) NOT NULL DEFAULT '酒窖A区-待分配',
      initial_qty DOUBLE NOT NULL,
      remaining_qty DOUBLE NOT NULL,
      unit VARCHAR(32) NOT NULL DEFAULT '瓶',
      expire_date VARCHAR(16) NULL,
      photos LONGTEXT NOT NULL DEFAULT ('[]'),
      status VARCHAR(32) NOT NULL DEFAULT 'STORED',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_custody_member FOREIGN KEY (member_id) REFERENCES members(id),
      CONSTRAINT fk_custody_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 13. 存酒/存茶取用核销实拍流水表
    CREATE TABLE IF NOT EXISTS custody_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      custody_id INT NOT NULL,
      member_id INT NOT NULL,
      action_type VARCHAR(32) NOT NULL,
      change_qty DOUBLE NOT NULL,
      remaining_after DOUBLE NOT NULL,
      booking_id INT NULL,
      operator_name VARCHAR(64) NOT NULL DEFAULT '酒窖管家',
      proof_photo LONGTEXT NOT NULL DEFAULT (''),
      remark VARCHAR(512) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_custody_logs_item FOREIGN KEY (custody_id) REFERENCES custody_items(id),
      CONSTRAINT fk_custody_logs_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 14. 雪茄专属寄养主表
    CREATE TABLE IF NOT EXISTS cigar_custodies (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      custody_no VARCHAR(64) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      order_item_id INT NULL,
      cigar_name VARCHAR(128) NOT NULL,
      brand VARCHAR(64) NOT NULL DEFAULT '',
      vitola_spec VARCHAR(128) NOT NULL DEFAULT '',
      humidor_code VARCHAR(128) NOT NULL DEFAULT '1号西班牙雪松恒温柜',
      slot_no VARCHAR(64) NOT NULL DEFAULT 'VIP-01',
      initial_count INT NOT NULL,
      remaining_count INT NOT NULL,
      checkin_date VARCHAR(16) NOT NULL,
      current_temp DOUBLE NOT NULL DEFAULT 18.5,
      current_humidity DOUBLE NOT NULL DEFAULT 68.0,
      expire_date VARCHAR(16) NULL,
      care_status VARCHAR(32) NOT NULL DEFAULT 'AGING',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_cigar_member FOREIGN KEY (member_id) REFERENCES members(id),
      CONSTRAINT fk_cigar_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 15. 雪茄养护巡检与取用记录表
    CREATE TABLE IF NOT EXISTS cigar_care_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      cigar_custody_id INT NOT NULL,
      member_id INT NOT NULL,
      log_type VARCHAR(32) NOT NULL,
      change_count INT NOT NULL DEFAULT 0,
      remaining_count INT NOT NULL,
      temperature DOUBLE NOT NULL DEFAULT 18.5,
      humidity DOUBLE NOT NULL DEFAULT 68.0,
      condition_note VARCHAR(512) NOT NULL DEFAULT '',
      photos LONGTEXT NOT NULL DEFAULT ('[]'),
      operator_name VARCHAR(64) NOT NULL DEFAULT '雪茄侍酒师',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_cigar_care_item FOREIGN KEY (cigar_custody_id) REFERENCES cigar_custodies(id),
      CONSTRAINT fk_cigar_care_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 16. 雪茄品鉴手账表
    CREATE TABLE IF NOT EXISTS cigar_tasting_notes (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      member_id INT NOT NULL,
      cigar_custody_id INT NULL,
      cigar_name VARCHAR(128) NOT NULL,
      tasting_date VARCHAR(16) NOT NULL,
      cut_type VARCHAR(32) NOT NULL DEFAULT '平剪',
      draw_rating INT NOT NULL DEFAULT 5,
      flavor_tags VARCHAR(512) NOT NULL DEFAULT '[]',
      pairing_drink VARCHAR(128) NOT NULL DEFAULT '',
      rating INT NOT NULL DEFAULT 5,
      review_content TEXT NOT NULL DEFAULT (''),
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_tasting_member FOREIGN KEY (member_id) REFERENCES members(id),
      CONSTRAINT fk_tasting_cigar FOREIGN KEY (cigar_custody_id) REFERENCES cigar_custodies(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 17. 会员资产转赠与过户总表
    CREATE TABLE IF NOT EXISTS asset_transfers (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      transfer_no VARCHAR(64) NOT NULL UNIQUE,
      sender_id INT NOT NULL,
      receiver_id INT NOT NULL,
      asset_type VARCHAR(32) NOT NULL,
      source_asset_id INT NULL,
      new_asset_id INT NULL,
      transfer_value DOUBLE NOT NULL,
      asset_summary VARCHAR(255) NOT NULL DEFAULT '',
      greeting_message VARCHAR(512) NOT NULL DEFAULT '',
      status VARCHAR(32) NOT NULL DEFAULT 'SUCCESS',
      verified_by_pwd TINYINT NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_transfer_sender FOREIGN KEY (sender_id) REFERENCES members(id),
      CONSTRAINT fk_transfer_receiver FOREIGN KEY (receiver_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 18. 动态会员码与支付二次密码验证流表
    CREATE TABLE IF NOT EXISTS payment_verifications (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      token VARCHAR(128) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      expire_at VARCHAR(64) NOT NULL,
      verify_mode VARCHAR(32) NOT NULL DEFAULT 'MOBILE_POPUP',
      order_payload LONGTEXT NULL,
      order_amount DOUBLE NOT NULL DEFAULT 0,
      status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
      fail_reason VARCHAR(512) NOT NULL DEFAULT '',
      confirmed_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_payverif_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 19. 敏感操作安全审计日志表
    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      operator_name VARCHAR(64) NOT NULL,
      operator_role VARCHAR(64) NOT NULL,
      action_type VARCHAR(64) NOT NULL,
      target_member_id INT NULL,
      ip_address VARCHAR(64) NOT NULL DEFAULT '127.0.0.1',
      reason VARCHAR(512) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 20. 会所品牌与店名自定义配置表
    CREATE TABLE IF NOT EXISTS club_settings (
      id INT NOT NULL PRIMARY KEY,
      club_name VARCHAR(64) NOT NULL DEFAULT '瀾庭',
      club_full_name VARCHAR(128) NOT NULL DEFAULT '澜庭雅集 · 私密会所',
      club_subtitle VARCHAR(128) NOT NULL DEFAULT 'LANTING PRIVATE CLUB',
      logo_text VARCHAR(16) NOT NULL DEFAULT '瀾',
      logo_url LONGTEXT NOT NULL DEFAULT (''),
      hero_badge VARCHAR(64) NOT NULL DEFAULT '岁时雅集',
      hero_title VARCHAR(128) NOT NULL DEFAULT '大隐于市 · 盛筵待知音',
      hero_desc VARCHAR(1000) NOT NULL DEFAULT '一席私宴须隔日而备，两局手谈伴古树茶香。名庄佳酿与古巴雪茄皆由专属执事为您恒温侍奉。',
      open_hours VARCHAR(64) NOT NULL DEFAULT '11:00 - 23:30',
      contact_phone VARCHAR(64) NOT NULL DEFAULT '021-68889999',
      club_address VARCHAR(255) NOT NULL DEFAULT '上海市黄浦区外滩源隐奢私宅壹号院',
      client_portal_url VARCHAR(255) NOT NULL DEFAULT '',
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 21. 多级管理角色与权限矩阵配置表
    CREATE TABLE IF NOT EXISTS role_configs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      role_code VARCHAR(64) NOT NULL UNIQUE,
      role_name VARCHAR(64) NOT NULL,
      description VARCHAR(512) NOT NULL DEFAULT '',
      permissions VARCHAR(1000) NOT NULL DEFAULT '[]',
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 22. 营销活动管理表
    CREATE TABLE IF NOT EXISTS campaigns (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      campaign_code VARCHAR(64) NOT NULL UNIQUE,
      title VARCHAR(128) NOT NULL,
      campaign_type VARCHAR(32) NOT NULL DEFAULT 'RECHARGE_PROMO',
      threshold_amount DOUBLE NOT NULL DEFAULT 0,
      bonus_cash DOUBLE NOT NULL DEFAULT 0,
      bonus_points INT NOT NULL DEFAULT 0,
      gift_product_id INT NULL,
      gift_name VARCHAR(128) NOT NULL DEFAULT '',
      gift_qty INT NOT NULL DEFAULT 0,
      badge_text VARCHAR(64) NOT NULL DEFAULT '',
      description VARCHAR(1000) NOT NULL DEFAULT '',
      start_date VARCHAR(16) NOT NULL DEFAULT '2026-01-01',
      end_date VARCHAR(16) NOT NULL DEFAULT '2027-12-31',
      is_active TINYINT NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 23. 库存出入库变动流水表
    CREATE TABLE IF NOT EXISTS inventory_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      log_no VARCHAR(64) NOT NULL UNIQUE,
      product_id INT NOT NULL,
      product_name VARCHAR(128) NOT NULL,
      change_type VARCHAR(32) NOT NULL,
      change_qty INT NOT NULL,
      stock_before INT NOT NULL,
      stock_after INT NOT NULL,
      unit_cost DOUBLE NOT NULL DEFAULT 0,
      remark VARCHAR(512) NOT NULL DEFAULT '',
      operator_name VARCHAR(64) NOT NULL DEFAULT '采购库管',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_inv_logs_product FOREIGN KEY (product_id) REFERENCES products(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 24. 库存盘点单主表
    CREATE TABLE IF NOT EXISTS stocktakes (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      stocktake_no VARCHAR(64) NOT NULL UNIQUE,
      scope_category VARCHAR(32) NOT NULL DEFAULT 'ALL',
      total_sku_count INT NOT NULL DEFAULT 0,
      abnormal_sku_count INT NOT NULL DEFAULT 0,
      diff_amount_total DOUBLE NOT NULL DEFAULT 0,
      status VARCHAR(32) NOT NULL DEFAULT 'COMPLETED',
      operator_name VARCHAR(64) NOT NULL DEFAULT '库管主管',
      remark VARCHAR(512) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 25. 库存盘点单明细表
    CREATE TABLE IF NOT EXISTS stocktake_items (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      stocktake_id INT NOT NULL,
      product_id INT NOT NULL,
      sku_code VARCHAR(64) NOT NULL,
      product_name VARCHAR(128) NOT NULL,
      category VARCHAR(32) NOT NULL,
      unit VARCHAR(32) NOT NULL,
      system_qty INT NOT NULL,
      actual_qty INT NOT NULL,
      diff_qty INT NOT NULL,
      unit_price DOUBLE NOT NULL,
      diff_amount DOUBLE NOT NULL,
      reason VARCHAR(512) NOT NULL DEFAULT '',
      CONSTRAINT fk_st_items_stocktake FOREIGN KEY (stocktake_id) REFERENCES stocktakes(id),
      CONSTRAINT fk_st_items_product FOREIGN KEY (product_id) REFERENCES products(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 26. 短信网关安全投递审计日志表
    CREATE TABLE IF NOT EXISTS sms_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      log_no VARCHAR(64) NOT NULL UNIQUE,
      template_code VARCHAR(64) NOT NULL,
      scene_label VARCHAR(128) NOT NULL DEFAULT '',
      masked_target VARCHAR(32) NOT NULL,
      obfuscated_target VARCHAR(32) NOT NULL,
      summary VARCHAR(512) NOT NULL DEFAULT '',
      provider_mode VARCHAR(32) NOT NULL DEFAULT 'SIMULATED',
      status VARCHAR(32) NOT NULL DEFAULT 'SENT',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 27. 会所自动推送通知消息表
    CREATE TABLE IF NOT EXISTS system_notifications (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      target_role VARCHAR(32) NOT NULL DEFAULT 'STAFF',
      target_member_id INT NULL,
      category VARCHAR(64) NOT NULL,
      title VARCHAR(255) NOT NULL,
      content VARCHAR(1000) NOT NULL,
      related_id INT NULL,
      is_read TINYINT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 28. 第三方支付与短信网关后台配置表（密钥AES-256-GCM加密保存）
    CREATE TABLE IF NOT EXISTS gateway_configs (
      gateway_key VARCHAR(64) PRIMARY KEY,
      is_enabled TINYINT NOT NULL DEFAULT 0,
      mode VARCHAR(32) NOT NULL DEFAULT 'SIMULATED',
      config_json LONGTEXT NOT NULL DEFAULT ('{}'),
      updated_by VARCHAR(64) NOT NULL DEFAULT 'SYSTEM',
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 29. 短信验证码防滥刷与单次校验表
    CREATE TABLE IF NOT EXISTS sms_verify_codes (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      target_key VARCHAR(128) NOT NULL,
      phone_obfuscated VARCHAR(32) NOT NULL,
      code VARCHAR(16) NOT NULL,
      purpose VARCHAR(32) NOT NULL DEFAULT 'SMS_VERIFY_CODE',
      is_used TINYINT NOT NULL DEFAULT 0,
      expire_at DATETIME NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_sms_code_target (target_key, purpose, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 30. 会员端线上储值申请/待核对收款单表（防未支付直接入账）
    CREATE TABLE IF NOT EXISTS recharge_requests (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      request_no VARCHAR(64) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      principal_amount DOUBLE NOT NULL,
      bonus_amount DOUBLE NOT NULL DEFAULT 0,
      campaign_id INT NULL,
      payment_channel VARCHAR(32) NOT NULL DEFAULT 'WECHAT',
      status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
      operator_name VARCHAR(64) NOT NULL DEFAULT '',
      remark VARCHAR(512) NOT NULL DEFAULT '',
      confirmed_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_recharge_req_member (member_id, status),
      CONSTRAINT fk_recharge_req_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 30B. 会员端线上购藏待确认/待支付订单表（微信/支付宝线上买单待核销入库）
    CREATE TABLE IF NOT EXISTS online_orders (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      online_order_no VARCHAR(64) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      items_json LONGTEXT NOT NULL,
      total_amount DOUBLE NOT NULL DEFAULT 0,
      points_used INT NOT NULL DEFAULT 0,
      points_deduct_amount DOUBLE NOT NULL DEFAULT 0,
      payable_amount DOUBLE NOT NULL DEFAULT 0,
      pay_channel VARCHAR(32) NOT NULL DEFAULT 'WECHAT',
      status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
      settled_order_id INT NULL,
      settled_order_no VARCHAR(64) NOT NULL DEFAULT '',
      operator_name VARCHAR(64) NOT NULL DEFAULT '',
      remark VARCHAR(512) NOT NULL DEFAULT '',
      confirmed_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_online_orders_member (member_id, status),
      CONSTRAINT fk_online_orders_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 31. 收银交接班与日结业财对账单表
    CREATE TABLE IF NOT EXISTS shift_settlements (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      settlement_no VARCHAR(64) NOT NULL UNIQUE,
      shift_date VARCHAR(16) NOT NULL,
      period_start VARCHAR(32) NOT NULL,
      period_end VARCHAR(32) NOT NULL,
      order_count INT NOT NULL DEFAULT 0,
      refund_count INT NOT NULL DEFAULT 0,
      gross_sales DOUBLE NOT NULL DEFAULT 0,
      refund_amount DOUBLE NOT NULL DEFAULT 0,
      balance_paid_total DOUBLE NOT NULL DEFAULT 0,
      cash_paid_total DOUBLE NOT NULL DEFAULT 0,
      credit_tab_total DOUBLE NOT NULL DEFAULT 0,
      recharge_principal_total DOUBLE NOT NULL DEFAULT 0,
      deposit_frozen_total DOUBLE NOT NULL DEFAULT 0,
      deposit_refund_total DOUBLE NOT NULL DEFAULT 0,
      operator_name VARCHAR(64) NOT NULL DEFAULT '财务主管',
      remark VARCHAR(512) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_shift_date (shift_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 32. 微信 / 支付宝扫码收银预下单与支付状态流水表
    CREATE TABLE IF NOT EXISTS payment_orders (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      pay_order_no VARCHAR(64) NOT NULL UNIQUE,
      member_id INT NOT NULL,
      pay_channel VARCHAR(32) NOT NULL,
      pay_mode VARCHAR(32) NOT NULL DEFAULT 'NATIVE_QR',
      amount DOUBLE NOT NULL,
      qr_content LONGTEXT NOT NULL,
      gateway_mode VARCHAR(32) NOT NULL DEFAULT 'SIMULATED',
      trade_no VARCHAR(128) NOT NULL DEFAULT '',
      order_payload LONGTEXT NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
      order_id INT NULL,
      operator_name VARCHAR(64) NOT NULL DEFAULT '收银执事',
      paid_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_pay_orders_member (member_id, status),
      CONSTRAINT fk_pay_orders_member FOREIGN KEY (member_id) REFERENCES members(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    -- 33. 商品与服务品类管理表
    CREATE TABLE IF NOT EXISTS product_categories (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(32) NOT NULL UNIQUE,
      name VARCHAR(64) NOT NULL,
      short_name VARCHAR(32) NOT NULL DEFAULT '',
      category_type VARCHAR(16) NOT NULL DEFAULT 'PHYSICAL',
      show_in_home TINYINT NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      is_system TINYINT NOT NULL DEFAULT 0,
      is_active TINYINT NOT NULL DEFAULT 1,
      description VARCHAR(255) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 兼容已存在旧表结构时的平滑补齐字段
  const memberStatusCol = await db.get(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'members' AND COLUMN_NAME = 'status'`
  );
  if (!memberStatusCol) {
    await db.exec("ALTER TABLE members ADD COLUMN status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' AFTER level;");
  }

  const clientUrlCol = await db.get(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'club_settings' AND COLUMN_NAME = 'client_portal_url'`
  );
  if (!clientUrlCol) {
    await db.exec("ALTER TABLE club_settings ADD COLUMN client_portal_url VARCHAR(255) NOT NULL DEFAULT '' AFTER club_address;");
  }
}
