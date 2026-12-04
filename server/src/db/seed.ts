import crypto from 'node:crypto';
import { closeDatabase, db, ensureDatabaseExists, withTransaction } from './database';
import { initSchema } from './schema';

function simpleHashStaffPwd(pwd: string): string {
  return crypto.createHash('sha256').update(`STAFF_SALT:${pwd}`).digest('hex');
}

export async function ensureSystemBootstrap(): Promise<void> {
  // 1. 店名与会所品牌基础配置
  const settingsCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM club_settings'))?.cnt || 0;
  if (settingsCnt === 0) {
    await db.run(`
      INSERT INTO club_settings (
        id, club_name, club_full_name, club_subtitle, logo_text, logo_url,
        hero_badge, hero_title, hero_desc, open_hours, contact_phone, club_address
      ) VALUES (1, '瀾庭', '澜庭雅集 · 私密会所', 'LANTING PRIVATE CLUB', '瀾', '', '岁时雅集', '大隐于市 · 盛筵待知音', '一席私宴须隔日而备，两局手谈伴古树茶香。名庄佳酿与古巴雪茄皆由专属执事为您恒温侍奉。', '11:00 - 23:30', '021-68889999', '上海市黄浦区外滩源隐奢私宅壹号院')
    `);
  }

  // 2. 多级管理角色与权限配置（董事长、财务、采购、收银、客户经理）
  const roleCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM role_configs'))?.cnt || 0;
  if (roleCnt === 0) {
    const insertRoleSql = `
      INSERT INTO role_configs (role_code, role_name, description, permissions)
      VALUES (?, ?, ?, ?)
    `;
    await db.run(insertRoleSql, [
      'SUPER_ADMIN',
      '董事长 / 总经理',
      '拥有全会所最高管理权限、联系方式调阅特权、品牌与系统参数配置权',
      JSON.stringify(['dashboard', 'bookings', 'pos', 'mobile_pos', 'custody', 'members', 'campaigns', 'inventory', 'settings']),
    ]);
    await db.run(insertRoleSql, [
      'FINANCE',
      '财务主管',
      '负责储值入金审核、收银账单冲正、董事白名单挂账月结清账及财务审计',
      JSON.stringify(['dashboard', 'pos', 'members', 'campaigns']),
    ]);
    await db.run(insertRoleSql, [
      'PURCHASING',
      '采购与库管主管',
      '负责名茶佳酿雪茄采购入库、库存盘点平账、低库存预警及窖藏台账管理',
      JSON.stringify(['inventory', 'custody', 'dashboard']),
    ]);
    await db.run(insertRoleSql, [
      'CASHIER',
      '收银执事',
      '负责案头 POS 扫码收银、手机端移动扫码收银与现场储值入金',
      JSON.stringify(['pos', 'mobile_pos', 'bookings']),
    ]);
    await db.run(insertRoleSql, [
      'ACCOUNT_MANAGER',
      '客户经理 / 专属管家',
      '负责贵宾席位排房、手机扫码收银、引荐关系维护及存酒雪茄日常核销',
      JSON.stringify(['dashboard', 'bookings', 'mobile_pos', 'custody', 'members']),
    ]);
  }

  // 3. 初始化系统管理员与各岗位初始账号（仅在未创建时初始化）
  const staffCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM staff_users'))?.cnt || 0;
  if (staffCnt === 0) {
    const insertStaffSql = `
      INSERT INTO staff_users (username, password_hash, name, role, super_decrypt_pwd_hash)
      VALUES (?, ?, ?, ?, ?)
    `;
    await db.run(insertStaffSql, ['boss', simpleHashStaffPwd('123456'), '总经理', 'SUPER_ADMIN', simpleHashStaffPwd('888888')]);
    await db.run(insertStaffSql, ['finance', simpleHashStaffPwd('123456'), '财务主管', 'FINANCE', null]);
    await db.run(insertStaffSql, ['purchasing', simpleHashStaffPwd('123456'), '采购库管主管', 'PURCHASING', null]);
    await db.run(insertStaffSql, ['cashier', simpleHashStaffPwd('123456'), '收银执事', 'CASHIER', null]);
    await db.run(insertStaffSql, ['manager', simpleHashStaffPwd('123456'), '客户经理', 'ACCOUNT_MANAGER', null]);
  }

  // 4. 推荐积分规则（严格一级推荐）
  const ruleCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM referral_configs'))?.cnt || 0;
  if (ruleCnt === 0) {
    const insertRuleSql = `
      INSERT INTO referral_configs (rule_code, trigger_stage, category_scope, self_ratio, level1_ratio, points_to_rmb_rate, max_deduct_percent)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    await db.run(insertRuleSql, ['RULE_TEA_WINE_CIGAR', 'ON_CONSUME', 'TEA', 0.02, 0.08, 1.0, 1.0]);
    await db.run(insertRuleSql, ['RULE_WINE', 'ON_CONSUME', 'WINE', 0.02, 0.06, 1.0, 1.0]);
    await db.run(insertRuleSql, ['RULE_CIGAR', 'ON_CONSUME', 'CIGAR', 0.02, 0.08, 1.0, 1.0]);
    await db.run(insertRuleSql, ['RULE_DINING', 'ON_CONSUME', 'DINING', 0.01, 0.03, 1.0, 1.0]);
    await db.run(insertRuleSql, ['RULE_MAHJONG', 'ON_CONSUME', 'MAHJONG', 0.01, 0.03, 1.0, 1.0]);
    await db.run(insertRuleSql, ['RULE_DEFAULT', 'ON_CONSUME', 'ALL', 0.01, 0.05, 1.0, 1.0]);
  }

  // 5. 场地物理资源（1号餐饮+棋牌，2号独立棋牌）
  const venueCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM venues'))?.cnt || 0;
  if (venueCnt === 0) {
    const insertVenueSql = `
      INSERT INTO venues (code, name, has_dining_table, has_mahjong_table, min_advance_days_for_dining, max_guests, package_price, description, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await db.run(insertVenueSql, [
      'ROOM_DINING_1',
      '「澜庭」餐饮棋牌综合包厢 (1号厅)',
      1,
      1,
      1,
      12,
      2800,
      '私房菜大圆桌(可容12位) + 静音红木棋牌桌。订餐连带使用棋牌桌，需至少提前1天预订。',
      1,
    ]);
    await db.run(insertVenueSql, [
      'ROOM_MAHJONG_2',
      '「竹韵」独立臻享棋牌室 (2号厅)',
      0,
      1,
      0,
      6,
      880,
      '独立私密茶叙与棋牌空间，配静音自动麻将机及功夫茶台，随时可订。',
      2,
    ]);
  }

  // 6. 商品与服务品类表初始化及历史品类平滑补齐
  const catCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM product_categories'))?.cnt || 0;
  if (catCnt === 0) {
    const defaultCats = [
      ['TEA', '古树茗茶', '名茶', 'PHYSICAL', 1, 10, 1, '古树普洱、正岩乌龙、老白茶等名茶库藏'],
      ['WINE', '传世佳酿', '佳酿', 'PHYSICAL', 1, 20, 1, '酱香白酒、单一麦芽威士忌与列级名庄佳酿'],
      ['CIGAR', '古巴雪茄', '雪茄', 'PHYSICAL', 1, 30, 1, '恒温保湿雪茄柜养护名品雪茄'],
      ['GIFT', '积分雅礼', '雅礼', 'PHYSICAL', 1, 40, 1, '积分商城专属兑换及会所定制礼盒'],
      ['DINING', '定制私宴', '餐饮', 'SERVICE', 0, 50, 1, '主厨定制私房雅宴与席位套餐'],
      ['TEAROOM', '茶室雅叙', '茶室', 'SERVICE', 0, 60, 1, '私密功夫茶室包场与侍茶服务'],
      ['MAHJONG', '棋牌茗局', '棋牌', 'SERVICE', 0, 70, 1, '独立棋牌雅室及半日/全日局费'],
    ];
    for (const c of defaultCats) {
      await db.run(
        `INSERT IGNORE INTO product_categories (code, name, short_name, category_type, show_in_home, sort_order, is_system, is_active, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        c
      );
    }
  }

  // 自动回填历史商品中出现过但尚未建档的品类编码
  const existingProdCats = await db.all<{ category: string }>('SELECT DISTINCT category FROM products');
  for (const row of existingProdCats) {
    const code = String(row.category || '').trim().toUpperCase();
    if (!code) continue;
    const isSvc = ['DINING', 'MAHJONG', 'TEAROOM', 'SERVICE'].includes(code);
    await db.run(
      `INSERT IGNORE INTO product_categories (code, name, short_name, category_type, show_in_home, sort_order, is_system, is_active, description)
       VALUES (?, ?, ?, ?, ?, 99, 0, 1, '历史商品自动归档品类')`,
      [code, code, code.slice(0, 8), isSvc ? 'SERVICE' : 'PHYSICAL', isSvc ? 0 : 1]
    );
  }

  // 6B. 基础商品与服务目录（仅在商品表为空时初始化）
  const prodCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM products'))?.cnt || 0;
  if (prodCnt === 0) {
    const insertProdSql = `
      INSERT INTO products (sku_code, category, sub_category, name, vintage_or_origin, unit, price, cost_price, min_safety_stock, points_price, stock_qty, support_custody, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const products = [
      ['TEA-001', 'TEA', '普洱茶', '勐海冰岛老寨古树熟茶', '2018年春茶 · 357g/饼', '饼', 3280, 1800, 15, 2800, 40, 1, '汤色红浓透亮，陈香蜜韵显著，支持茶仓寄存。'],
      ['TEA-002', 'TEA', '乌龙茶', '武夷山牛栏坑正岩肉桂', '2024头春炭焙 · 150g/罐', '罐', 2680, 1480, 15, 2400, 25, 1, '桂皮香锐利霸气，岩骨花香，醇厚回甘。'],
      ['TEA-003', 'TEA', '白茶', '福鼎太姥山荒野老白茶', '2016年寿眉 · 300g/饼', '饼', 1580, 860, 15, 1400, 50, 1, '药香枣香浓郁，煮饮极佳。'],
      ['WINE-001', 'WINE', '酱香白酒', '贵州茅台酒 (53度飞天)', '2022年批次 · 500ml', '瓶', 2980, 1980, 15, null, 60, 1, '高端宴请首选，支持酒窖整瓶/余量寄存。'],
      ['WINE-002', 'WINE', '威士忌', '麦卡伦 18 年雪莉桶单一麦芽', '苏格兰斯佩塞 · 700ml', '瓶', 3680, 2200, 10, 3500, 30, 1, '干果、生姜与雪莉橡木桶馥郁香气，配雪茄绝佳。'],
      ['WINE-003', 'WINE', '葡萄酒', '拉菲古堡正牌红葡萄酒 (Château Lafite)', '2016年份 · 750ml', '瓶', 9800, 6200, 8, null, 12, 1, '需提前2小时醒酒，适合「澜庭」私房宴。'],
      ['CIGAR-001', 'CIGAR', '古巴雪茄', '高希霸世纪六号 (Cohiba Siglo VI)', '25支原木滑盖盒 · 52x150mm', '盒', 18800, 11800, 5, null, 8, 1, '古巴皇冠级经典，整盒购买免费尊享恒温雪茄柜醇化寄养。'],
      ['CIGAR-002', 'CIGAR', '古巴雪茄', '蒙特克里斯托 2 号 (Montecristo No.2)', '鱼雷型 · 52x156mm', '支', 460, 280, 20, 420, 80, 1, '奶油咖啡与雪松木香平衡，适合单支品鉴。'],
      ['CIGAR-003', 'CIGAR', '古巴雪茄', '帕特加斯 D4 (Partagas Serie D No.4)', '罗布图 · 50x124mm', '支', 320, 190, 20, 280, 120, 1, '胡椒与可可浓郁风味，新手老饕皆宜。'],
      ['DINING-001', 'DINING', '私房晚宴', '「澜庭」定制黑松露潮粤私房宴', '每桌10位标准 · 提前1天预订', '席', 6880, 3200, 0, null, 999, 0, '含主厨时令海鲜/靓汤/位上主菜，含当晚包厢内1号棋牌桌使用权。'],
      ['TEAROOM-001', 'TEAROOM', '茶室雅叙', '私密功夫茶室雅座 (2小时)', '含执事冲泡古树名茶1泡及茶点', '场', 580, 120, 0, 500, 999, 0, '静谧私密茶叙空间，配专业紫砂煮茶器具与时令茶果。'],
      ['MAHJONG-001', 'MAHJONG', '棋牌茶叙', '独立棋牌包厢半日雅集 (4小时)', '含功夫茶水1套及精致果盘', '场', 880, 200, 0, 800, 999, 0, '适用于「竹韵」2号棋牌室或空闲时段1号包厢棋牌桌。'],
      ['GIFT-001', 'GIFT', '积分好礼', '会所定制黄花梨雪茄剪+打火机礼盒', '积分专享兑换', '套', 1200, 540, 5, 980, 15, 0, '会所积分商城专属兑礼，前台直接核销领取。'],
    ];
    for (const p of products) {
      await db.run(insertProdSql, p);
    }
  }

  // 7. 营销活动管理默认配置（仅在活动表为空时初始化）
  const campCnt = (await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM campaigns'))?.cnt || 0;
  if (campCnt === 0) {
    const insCampSql = `
      INSERT INTO campaigns (
        campaign_code, title, campaign_type, threshold_amount, bonus_cash, bonus_points,
        gift_product_id, gift_name, gift_qty, badge_text, description, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `;
    await db.run(insCampSql, [
      'CMP-TOPUP-10K',
      '尊享金卡储值礼遇',
      'RECHARGE_PROMO',
      10000,
      1000,
      500,
      3,
      '福鼎太姥山荒野老白茶 (饼)',
      1,
      '入门臻选',
      '储值满 ¥10,000 赠 ¥1,000 礼金 + 500 积分 + 荒野老白茶 1 饼',
    ]);
    await db.run(insCampSql, [
      'CMP-TOPUP-30K',
      '雅集甄选储值礼遇',
      'RECHARGE_PROMO',
      30000,
      4000,
      1800,
      2,
      '武夷山牛栏坑正岩肉桂 (罐)',
      1,
      '雅集甄选',
      '储值满 ¥30,000 赠 ¥4,000 礼金 + 1,800 积分 + 牛栏坑肉桂 1 罐',
    ]);
    await db.run(insCampSql, [
      'CMP-TOPUP-50K',
      '黑金晋升储值礼遇',
      'RECHARGE_PROMO',
      50000,
      8000,
      3500,
      9,
      '帕特加斯 D4 古巴雪茄 (支)',
      5,
      '晋升黑金',
      '储值满 ¥50,000 直升黑金会籍，赠 ¥8,000 礼金 + 3,500 积分 + 帕特加斯雪茄 5 支',
    ]);
    await db.run(insCampSql, [
      'CMP-TOPUP-100K',
      '传世私享储值礼遇',
      'RECHARGE_PROMO',
      100000,
      18000,
      8800,
      5,
      '麦卡伦 18 年雪莉桶单一麦芽 (瓶)',
      1,
      '传世私享',
      '储值满 ¥100,000 专享雪茄恒温私柜，赠 ¥18,000 礼金 + 8,800 积分 + 麦卡伦18年 1 瓶',
    ]);
    await db.run(insCampSql, [
      'CMP-CONSUME-8K',
      '私房晚宴满额品鉴礼',
      'CONSUME_GIFT',
      8000,
      0,
      600,
      8,
      '蒙特克里斯托 2 号雪茄 (支)',
      2,
      '满额赠礼',
      '单次消费满 ¥8,000 额外获赠 600 礼遇积分及蒙特 2 号古巴雪茄 2 支',
    ]);
  }
}

export async function seedDatabase(forceReset = false): Promise<void> {
  await ensureDatabaseExists();
  await initSchema();

  if (forceReset) {
    const tables = [
      'payment_orders',
      'shift_settlements',
      'online_orders',
      'recharge_requests',
      'sms_verify_codes',
      'system_notifications',
      'sms_logs',
      'stocktake_items',
      'stocktakes',
      'inventory_logs',
      'campaigns',
      'security_audit_logs',
      'payment_verifications',
      'asset_transfers',
      'cigar_tasting_notes',
      'cigar_care_logs',
      'cigar_custodies',
      'custody_logs',
      'custody_items',
      'order_items',
      'orders',
      'booking_waitlists',
      'bookings',
      'products',
      'product_categories',
      'venues',
      'referral_configs',
      'points_logs',
      'wallet_logs',
      'role_configs',
      'club_settings',
      'gateway_configs',
      'members',
      'staff_users',
    ];
    await db.exec('SET FOREIGN_KEY_CHECKS = 0;');
    try {
      for (const t of tables) {
        await db.exec(`TRUNCATE TABLE \`${t}\`;`);
      }
    } finally {
      await db.exec('SET FOREIGN_KEY_CHECKS = 1;');
    }
  }

  await withTransaction(async () => {
    await ensureSystemBootstrap();
  });
}

if (require.main === module) {
  (async () => {
    await seedDatabase(true);
    console.log('Production MySQL database initialized cleanly (zero demo/fake member data).');
    await closeDatabase();
  })().catch((err) => {
    console.error('❌ MySQL 初始化失败:', err);
    process.exit(1);
  });
}
