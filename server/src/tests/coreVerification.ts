import assert from 'node:assert';
import { seedDatabase } from '../db/seed';
import { closeDatabase, db } from '../db/database';
import { hashRealPhone, isValidPhone, obfuscatePhone, restorePhone } from '../utils/phoneCipher';
import { hashPayPassword } from '../utils/security';
import {
  cancelBooking,
  createBooking,
  createVenue,
  deleteVenue,
  getVenueAvailability,
  joinWaitlist,
  updateVenue,
} from '../services/bookingService';
import {
  confirmOnlineOrder,
  confirmPendingVerification,
  createOnlineOrderRequest,
  issueMemberDynamicCode,
  previewOrderCalculation,
  rechargeMember,
  refundOrder,
  scanDynamicCodeForOrder,
  executeOrderSettlement,
  verifyMemberPayPasswordStrict,
} from '../services/orderService';
import { getAdminFullReferralTree, getMemberDirectReferrals } from '../services/referralService';
import { transferAssetToMember } from '../services/transferService';
import {
  getGatewayRuntimeConfig,
  getPublicGatewayStatus,
  saveGatewayConfig,
  validateGatewayConfig,
} from '../services/gatewayConfigService';
import {
  cancelScanPayOrder,
  confirmManualScanPayOrder,
  createScanPayOrder,
  detectAuthCodeChannel,
  getScanPayOrderStatus,
} from '../services/paymentGatewayService';
import {
  createShiftSettlement,
  getMemberCareAlerts,
  getShiftSettlementPreview,
} from '../services/reportService';
import { dispatchSmsSecurely } from '../utils/smsGateway';

async function registerTestMember(params: {
  memberNo: string;
  name: string;
  phone: string;
  payPassword: string;
  referrerId?: number | null;
}): Promise<number> {
  const pwd = hashPayPassword(params.payPassword);
  let refPath = '/';
  if (params.referrerId) {
    const ref = await db.get<any>('SELECT id, referrer_path FROM members WHERE id = ?', [params.referrerId]);
    if (ref) refPath = `${ref.referrer_path}${ref.id}/`;
  }
  const info = await db.run(
    `INSERT INTO members (member_no, name, phone_obfuscated, phone_hash, phone_last3, level, pay_password_hash, pay_password_salt, referrer_id, referrer_path)
     VALUES (?, ?, ?, ?, ?, 'GOLD', ?, ?, ?, ?)`,
    [
      params.memberNo,
      params.name,
      obfuscatePhone(params.phone),
      hashRealPhone(params.phone),
      params.phone.slice(-3),
      pwd.hash,
      pwd.salt,
      params.referrerId || null,
      refPath,
    ]
  );
  return Number(info.lastInsertRowid);
}

async function runAllTests() {
  console.log('🚀 开始执行会所管理系统【生产环境准入】全流程自动化验证 (MySQL)...\n');

  try {
    // 1. 初始化生产纯净数据库并校验无任何写死/体验会员数据
    await seedDatabase(true);
    const initialMemberCnt = Number((await db.get<any>('SELECT COUNT(*) as cnt FROM members')).cnt);
    const initialOrderCnt = Number((await db.get<any>('SELECT COUNT(*) as cnt FROM orders')).cnt);
    const initialBookingCnt = Number((await db.get<any>('SELECT COUNT(*) as cnt FROM bookings')).cnt);
    const roleCnt = Number((await db.get<any>('SELECT COUNT(*) as cnt FROM role_configs')).cnt);
    assert.strictEqual(initialMemberCnt, 0, '生产初始化后会员表必须为空（0演示数据）');
    assert.strictEqual(initialOrderCnt, 0, '生产初始化后订单表必须为空');
    assert.strictEqual(initialBookingCnt, 0, '生产初始化后预订表必须为空');
    assert.strictEqual(roleCnt, 5, '生产初始化必须包含5级岗位角色权限配置');
    console.log('   ✅ [生产环境检查] 数据库零Mock/零体验数据校验通过，5级RBAC岗位角色已就绪！\n');

    // ------------------------------------------------------------------
    // 测试1：手机号码前3后3保留 + 中间5位算法可逆混淆
    // ------------------------------------------------------------------
    console.log('▶ [测试 1] 手机号算法加密转换与双向无损还原...');
    for (let i = 0; i < 50; i++) {
      const randPhone = `13${Math.floor(Math.random() * 10)}${String(10000000 + Math.floor(Math.random() * 89999999))}`;
      const obf = obfuscatePhone(randPhone);
      assert.strictEqual(isValidPhone(obf), true, '转换后仍须为合法11位数字');
      assert.strictEqual(obf.slice(0, 3), randPhone.slice(0, 3), '前3位必须正确保留');
      assert.strictEqual(obf.slice(8, 11), randPhone.slice(8, 11), '后3位必须正确保留');
      assert.notStrictEqual(obf, randPhone, '中间5位必须发生置换变化');
      const restored = restorePhone(obf);
      assert.strictEqual(restored, randPhone, '还原算法必须100%精准恢复真实号码');
    }
    console.log('   ✅ 50组随机手机号转换与还原测试全部通过！\n');

    // 注册 3 位测试会员构建三级血缘链 A(id=1) -> B(id=2) -> C(id=3)，并在活动管理下完成储值
    const memberA = await registerTestMember({
      memberNo: 'VIP-0001',
      name: '测试会员A',
      phone: '13812345001',
      payPassword: '123456',
      referrerId: null,
    });
    const memberB = await registerTestMember({
      memberNo: 'VIP-0002',
      name: '测试会员B',
      phone: '13922334002',
      payPassword: '123456',
      referrerId: memberA,
    });
    const memberC = await registerTestMember({
      memberNo: 'VIP-0003',
      name: '测试会员C',
      phone: '13655667003',
      payPassword: '123456',
      referrerId: memberB,
    });

    // 验证储值联动营销活动自动赠送礼金、积分及实物礼品入窖
    const topupA = await rechargeMember({
      memberId: memberA,
      principalAmount: 50000,
      paymentChannel: 'WECHAT',
      operatorName: '系统自测',
    });
    assert.strictEqual(topupA.balanceBonus, 8000, '储值5万应自动命中活动赠送8000礼金');
    assert.strictEqual(topupA.rewardPoints, 3500, '储值5万应自动命中活动赠送3500积分');
    assert.ok(topupA.giftSummary.includes('帕特加斯'), '储值5万应自动赠送实物雪茄入柜');

    await rechargeMember({
      memberId: memberC,
      principalAmount: 30000,
      paymentChannel: 'WECHAT',
      operatorName: '系统自测',
    });

    // ------------------------------------------------------------------
    // 测试2：餐饮提前1天限制 + 2桌棋牌防冲突 + 饮食禁忌 + 定金退改
    // ------------------------------------------------------------------
    console.log('▶ [测试 2] 餐饮提前1天校验、1桌餐+2桌棋牌防撞单与饮食禁忌...');
    const todayStr = new Date().toISOString().slice(0, 10);
    const futureDate = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);

    await assert.rejects(async () => {
      await createBooking({
        memberId: memberA,
        serviceType: 'DINING_WITH_MAHJONG',
        bookingDate: todayStr,
        timeSlot: 'DINNER',
        guestCount: 8,
        dietaryTags: ['海鲜过敏'],
        dietaryNotes: '测试当天订餐拦截',
      });
    }, /至少提前1天预订/);

    const bk1 = await createBooking({
      memberId: memberA,
      serviceType: 'DINING_WITH_MAHJONG',
      bookingDate: futureDate,
      timeSlot: 'DINNER',
      guestCount: 10,
      dietaryTags: ['海鲜过敏', '免辣'],
      dietaryNotes: '清淡粤菜，禁用海鲜高汤',
      freezeDeposit: true,
      depositAmount: 1000,
    });
    assert.strictEqual((bk1.booking as any).venue_id, 1);
    assert.strictEqual((bk1.booking as any).locks_mahjong, 1);

    const bk2 = await createBooking({
      memberId: memberB,
      serviceType: 'MAHJONG_ONLY',
      bookingDate: futureDate,
      timeSlot: 'DINNER',
      guestCount: 4,
      dietaryTags: [],
      dietaryNotes: '',
    });
    assert.strictEqual((bk2.booking as any).venue_id, 2);

    await assert.rejects(async () => {
      await createBooking({
        memberId: memberC,
        serviceType: 'MAHJONG_ONLY',
        bookingDate: futureDate,
        timeSlot: 'DINNER',
        guestCount: 4,
        dietaryTags: [],
        dietaryNotes: '',
      });
    }, /2 桌棋牌均已订满/);

    const avail = await getVenueAvailability(futureDate);
    assert.strictEqual(avail.slots.DINNER.availableMahjongCount, 0);

    const cancelRes = await cancelBooking((bk1.booking as any).id);
    assert.match(cancelRes.message, /全额退还定金/);
    console.log('   ✅ 餐饮提前1天限制、2桌棋牌防撞单、饮食禁忌档案、定金冻结与退还验证通过！\n');

    // ------------------------------------------------------------------
    // 测试3：动态会员码 + 本人二次密码验证 + 自动存酒寄养 + 严格一级推荐积分与视野隔离
    // ------------------------------------------------------------------
    console.log('▶ [测试 3] 动态码二次密码扣款、自动存酒雪茄 & 严格一级推荐积分与视野隔离...');
    const aBefore = (await db.get<any>('SELECT points_balance FROM members WHERE id = ?', [memberA])).points_balance;
    const bBefore = (await db.get<any>('SELECT points_balance FROM members WHERE id = ?', [memberB])).points_balance;

    const dynCode = await issueMemberDynamicCode(memberC);
    assert.ok(dynCode.token.startsWith(`MC:${memberC}:`));

    const scanRes = await scanDynamicCodeForOrder({
      dynamicToken: dynCode.token,
      verifyMode: 'MOBILE_POPUP',
      orderPayload: {
        orderType: 'PRODUCT_BUY',
        payChannel: 'BALANCE',
        items: [
          { productId: 5, quantity: 1, consumeMode: 'INTO_CUSTODY', cabinetLocation: '酒窖VIP-C09' },
          { productId: 7, quantity: 1, consumeMode: 'INTO_CUSTODY', slotNo: 'VIP-18' },
        ],
      },
    });
    assert.strictEqual(scanRes.status, 'AWAITING_MEMBER_PASSWORD');

    await assert.rejects(async () => {
      await confirmPendingVerification({
        verificationId: Number(scanRes.verificationId),
        memberId: memberC,
        payPassword: '999999',
      });
    }, /支付密码错误/);

    const paidRes = await confirmPendingVerification({
      verificationId: Number(scanRes.verificationId),
      memberId: memberC,
      payPassword: '123456',
    });
    assert.strictEqual(paidRes.status, 'PAID');
    assert.strictEqual(paidRes.createdCustodies.length, 1, '应自动生成1条存酒记录');
    assert.strictEqual(paidRes.createdCigars.length, 1, '应自动生成1条雪茄寄养记录(25支)');

    const aAfter = (await db.get<any>('SELECT points_balance FROM members WHERE id = ?', [memberA])).points_balance;
    const bAfter = (await db.get<any>('SELECT points_balance FROM members WHERE id = ?', [memberB])).points_balance;

    assert.strictEqual(aAfter, aBefore, '严格一级分销：C消费，二级上级A绝不能获得积分！');
    assert.ok(bAfter > bBefore, `严格一级分销：直推人B必须获得一级推荐积分（增量: ${bAfter - bBefore}）`);

    const aRefs = await getMemberDirectReferrals(memberA);
    assert.strictEqual(aRefs.directCount, 1);
    assert.strictEqual(aRefs.directFriends[0].name, '测试会员B');
    assert.strictEqual(aRefs.directFriends.some((f: any) => f.name === '测试会员C'), false, 'A绝不能看到B推荐的C');

    const fullTree = await getAdminFullReferralTree();
    assert.strictEqual(fullTree[0].children[0].children[0].name, '测试会员C');

    await refundOrder(Number((paidRes.order as any).id), '财务主管', '退单冲正验证');
    const bAfterRefund = (await db.get<any>('SELECT points_balance FROM members WHERE id = ?', [memberB])).points_balance;
    assert.strictEqual(bAfterRefund, bBefore, '退单后B获得的一级推荐积分必须全额自动冲正');
    console.log('   ✅ 动态码二次验证扣款、自动寄存入柜、严格一级积分与视野隔离、退单积分冲正全部通过！\n');

    // ------------------------------------------------------------------
    // 测试4：会员资产转赠过户（余额 + 寄养雪茄）
    // ------------------------------------------------------------------
    console.log('▶ [测试 4] 会员资产转赠（储值余额 + 寄养雪茄拆分过户）...');
    const t1 = await transferAssetToMember({
      senderId: memberA,
      receiverIdentifier: '13922334002',
      assetType: 'BALANCE',
      amountOrQty: 5000,
      greetingMessage: '祝商祺顺利',
      payPassword: '123456',
    });
    assert.strictEqual(t1.receiverName, '测试会员B');

    const aCigar = await db.get<any>('SELECT id FROM cigar_custodies WHERE member_id = ?', [memberA]);
    const t2 = await transferAssetToMember({
      senderId: memberA,
      receiverIdentifier: 'VIP-0002',
      assetType: 'CIGAR',
      sourceAssetId: aCigar.id,
      amountOrQty: 2,
      greetingMessage: '好茄品鉴',
      payPassword: '123456',
    });
    assert.ok(t2.newAssetId);
    console.log('   ✅ 余额与寄养雪茄好友转赠过户全流程通过！\n');

    // ------------------------------------------------------------------
    // 测试5：预订冻结定金核销抵扣（防双扣）、消费满额赠、按时段精准候补、短信/通知落库
    // ------------------------------------------------------------------
    console.log('▶ [测试 5] 预订定金抵扣餐费、消费满赠、按时段候补与通知/短信审计...');
    const futureDate2 = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
    const bkLunch = await createBooking({
      memberId: memberA,
      serviceType: 'DINING_WITH_MAHJONG',
      bookingDate: futureDate2,
      timeSlot: 'LUNCH',
      guestCount: 6,
      dietaryTags: ['免辣'],
      dietaryNotes: '测试定金抵扣与通知推送',
      freezeDeposit: true,
      depositAmount: 1000,
    });
    // 登记同日 DINNER（不冲突）和 LUNCH（冲突）两条候补
    await joinWaitlist({
      memberId: memberB,
      targetDate: futureDate2,
      timeSlot: 'DINNER',
      guestCount: 6,
      dietaryTags: [],
      dietaryNotes: '晚席候补',
    });
    await joinWaitlist({
      memberId: memberC,
      targetDate: futureDate2,
      timeSlot: 'LUNCH',
      guestCount: 6,
      dietaryTags: [],
      dietaryNotes: '午席候补',
    });

    // 试算关联预订：6880私房宴，应扣除已冻结1000定金，实付5880
    const previewWithDeposit = await previewOrderCalculation(memberA, {
      bookingId: Number((bkLunch.booking as any).id),
      orderType: 'POS_CONSUME',
      payChannel: 'BALANCE',
      items: [{ productId: 10, quantity: 1, consumeMode: 'IN_STORE' }],
    });
    assert.strictEqual(previewWithDeposit.depositAppliedAmount, 1000, '关联预订必须抵扣已冻结定金 ¥1,000');
    assert.strictEqual(previewWithDeposit.payableAmount, 5880, '扣减定金后实付金额必须为 ¥5,880（绝不双扣）');

    // 执行结账：实际消费 6880 + 1580 = 8460 >= 8000，应触发 CMP-CONSUME-8K 消费满赠
    const settleRes = await executeOrderSettlement(memberA, {
      bookingId: Number((bkLunch.booking as any).id),
      orderType: 'POS_CONSUME',
      payChannel: 'CASH',
      items: [
        { productId: 10, quantity: 1, consumeMode: 'IN_STORE' },
        { productId: 3, quantity: 1, consumeMode: 'TAKEAWAY' },
      ],
    });
    assert.strictEqual(settleRes.depositAppliedAmount, 1000);
    assert.strictEqual((settleRes.order as any).cash_paid_amount, 7460);
    assert.ok(settleRes.campaignReward && settleRes.campaignReward.bonusPoints === 600, '满8000消费应自动触发 CONSUME_GIFT 赠送600积分');
    const bkAfterSettle = await db.get<any>('SELECT status, deposit_status FROM bookings WHERE id = ?', [
      (bkLunch.booking as any).id,
    ]);
    assert.strictEqual(bkAfterSettle.status, 'COMPLETED');
    assert.strictEqual(bkAfterSettle.deposit_status, 'APPLIED');

    // 测试取消 LUNCH 预订只通知 LUNCH 候补，绝不误通知 DINNER 候补
    const bkLunch2 = await createBooking({
      memberId: memberA,
      serviceType: 'DINING_WITH_MAHJONG',
      bookingDate: futureDate,
      timeSlot: 'LUNCH',
      guestCount: 6,
      dietaryTags: [],
      dietaryNotes: '',
      freezeDeposit: false,
    });
    await joinWaitlist({ memberId: memberB, targetDate: futureDate, timeSlot: 'DINNER', guestCount: 4, dietaryTags: [], dietaryNotes: '晚席' });
    await joinWaitlist({ memberId: memberC, targetDate: futureDate, timeSlot: 'LUNCH', guestCount: 4, dietaryTags: [], dietaryNotes: '午席' });
    const cLunch = await cancelBooking((bkLunch2.booking as any).id);
    assert.strictEqual(cLunch.notifiedWaitlistCount, 1);
    assert.strictEqual(cLunch.waitlists[0].member_id, memberC, '取消午席必须只通知午席候补 memberC');

    // 验证通知与短信日志落库且不含明文手机号
    const staffNotices = await db.all("SELECT * FROM system_notifications WHERE target_role = 'STAFF'");
    const smsAuditRows = await db.all('SELECT * FROM sms_logs');
    assert.ok(staffNotices.length >= 2, '预订与取消应自动推送站内通知');
    assert.ok(smsAuditRows.length >= 3, '短信网关必须写入 sms_logs 审计记录');
    assert.strictEqual(JSON.stringify(smsAuditRows).includes('13812345001'), false, '短信日志中绝不能出现真实明文手机号');
    console.log('   ✅ 预订定金抵扣、消费满赠触发、按餐段精准候补、站内推送与脱敏短信审计全部通过！\n');

    // ------------------------------------------------------------------
    // 测试 6：后台动态增删改房间名称、数量及容量并实时联动排期分配
    // ------------------------------------------------------------------
    console.log('▶ [测试 6] 动态管理房间名称、数量并实时驱动排期矩阵...');
    const newRoom: any = await createVenue({
      name: '「听松」三号独立茶棋包厢',
      hasDiningTable: false,
      hasMahjongTable: true,
      maxGuests: 6,
      packagePrice: 980,
      description: '三号静音棋牌房',
    });
    const renamedRoom: any = await updateVenue(newRoom.id, {
      name: '「听松轩」三号臻品棋牌室',
      maxGuests: 8,
    });
    assert.strictEqual(renamedRoom.name, '「听松轩」三号臻品棋牌室');
    const avExpanded = await getVenueAvailability(futureDate);
    assert.strictEqual(avExpanded.slots.LUNCH.totalMahjongCount, 3, '新增房间后棋牌总席位应动态变为 3 桌');

    const bkNewRoom = await createBooking({
      memberId: memberA,
      venueId: newRoom.id,
      serviceType: 'MAHJONG_ONLY',
      bookingDate: futureDate,
      timeSlot: 'LUNCH',
      guestCount: 4,
      dietaryTags: [],
      dietaryNotes: '',
    });
    assert.strictEqual((bkNewRoom.booking as any).venue_id, newRoom.id);

    // 未完结预订存在时应拦截物理删除
    await assert.rejects(async () => await deleteVenue(newRoom.id), /未完结预订/);

    // 测试新建一间未发生任何预订的纯餐饮房间，可正常删除
    const tempRoom: any = await createVenue({
      name: '临时试运营私宴厅',
      hasDiningTable: true,
      hasMahjongTable: false,
      minAdvanceDaysForDining: 1,
      maxGuests: 12,
    });
    const avTwoDining = await getVenueAvailability(futureDate);
    assert.strictEqual(avTwoDining.slots.DINNER.totalDiningCount, 2, '新增餐饮包厢后餐饮席位应动态变为 2 间');
    await deleteVenue(tempRoom.id);
    const avBackOneDining = await getVenueAvailability(futureDate);
    assert.strictEqual(avBackOneDining.slots.DINNER.totalDiningCount, 1);
    console.log('   ✅ 房间名称、数量增删改及动态排期分配与删除保护校验全部通过！\n');

    // ------------------------------------------------------------------
    // 测试 7：支付与短信网关后台配置（AES-256-GCM加密存储、脱敏回显、短信通道切换）
    // ------------------------------------------------------------------
    console.log('▶ [测试 7] 支付与短信网关配置加密落库、脱敏读取与短信通道联动...');
    const savedWx = await saveGatewayConfig(
      'WECHAT_PAY',
      {
        isEnabled: true,
        mode: 'SANDBOX',
        config: {
          appId: 'wx_test_appid_123',
          mchId: '1900008888',
          certSerialNo: 'SERIAL9999',
          apiV3Key: '12345678901234567890123456789012',
          privateKeyPem: '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQ\n-----END PRIVATE KEY-----',
          notifyUrl: 'https://club.example.com/api/pay/wechat/notify',
        },
      },
      '总经理',
      'SUPER_ADMIN'
    );
    assert.strictEqual(savedWx.ready, true);
    assert.strictEqual(savedWx.config.apiV3Key.includes('****'), true, '接口返回必须对 APIv3 密钥脱敏');
    assert.strictEqual(savedWx.config.privateKeyPem.includes('BEGIN PRIVATE KEY'), false, '接口返回不得明文回显私钥');

    // 验证数据库落库为 AES-256-GCM 密文且传回掩码不会破坏原密钥
    const rawDbRow = await db.get<any>("SELECT config_json FROM gateway_configs WHERE gateway_key = 'WECHAT_PAY'");
    assert.strictEqual(rawDbRow.config_json.includes('ENCv1:'), true, '数据库必须使用 ENCv1 AES-256-GCM 密文落库');
    await saveGatewayConfig(
      'WECHAT_PAY',
      { isEnabled: true, mode: 'PRODUCTION', config: { apiV3Key: savedWx.config.apiV3Key } },
      '总经理',
      'SUPER_ADMIN'
    );
    const runtimeWx = await getGatewayRuntimeConfig('WECHAT_PAY');
    assert.strictEqual(runtimeWx.config.apiV3Key, '12345678901234567890123456789012', '掩码保存必须保留原解密密钥');
    assert.strictEqual((await validateGatewayConfig('WECHAT_PAY')).ok, true);

    await saveGatewayConfig(
      'SMS_GATEWAY',
      {
        isEnabled: true,
        config: {
          provider: 'ALIYUN',
          accessKeyId: 'LTAI5tTestKeyId',
          accessKeySecret: 'TestSecretKey999888',
          signName: '澜庭私邸',
          region: 'cn-hangzhou',
          templates: { SMS_VERIFY_CODE: 'SMS_465001122' },
        },
      },
      '总经理',
      'SUPER_ADMIN'
    );
    const obfPhone = obfuscatePhone('13812345001');
    const smsDispatch = await dispatchSmsSecurely(obfPhone, 'SMS_VERIFY_CODE', {});
    assert.strictEqual(smsDispatch.providerMode, 'ALIYUN', '启用后台阿里云短信配置后，网关派发应同步切换为 ALIYUN 模式');
    assert.strictEqual(smsDispatch.summary.includes('SMS_465001122'), true);

    const pubGw = await getPublicGatewayStatus();
    assert.strictEqual(pubGw.wechatPay.ready, true);
    assert.strictEqual(pubGw.sms.provider, 'ALIYUN');
    console.log('   ✅ 支付与短信网关密钥加密、脱敏回显、格式校验与动态读取全部通过！\n');

    // ------------------------------------------------------------------
    // 测试 8：微信小程序 & 一键登录策略后台可配置 + 日结交接班对账 + 沉睡客户关怀预警
    // ------------------------------------------------------------------
    console.log('▶ [测试 8] 微信小程序/一键登录后台参数配置、日结对账与沉睡预警...');
    const savedMini = await saveGatewayConfig(
      'WECHAT_MINIAPP',
      {
        isEnabled: true,
        mode: 'LIVE',
        config: {
          appId: 'wx1234567890abcdef',
          appSecret: 'miniapp_secret_9876543210abcdef',
          phoneQuickLoginEnabled: true,
          autoRegisterEnabled: true,
          defaultLevel: 'GOLD',
        },
      },
      '总经理',
      'SUPER_ADMIN'
    );
    assert.strictEqual(savedMini.ready, true);
    assert.strictEqual(savedMini.config.appSecret.includes('****'), true, '小程序 AppSecret 必须脱敏回显');
    assert.strictEqual((await validateGatewayConfig('WECHAT_MINIAPP')).ok, true);

    await saveGatewayConfig(
      'AUTH_LOGIN_POLICY',
      {
        isEnabled: true,
        config: {
          passwordLoginEnabled: true,
          smsQuickLoginEnabled: true,
          wechatMpAutoLoginEnabled: true,
          miniappQuickLoginEnabled: true,
          smsCodeTtlMinutes: 5,
          maxLoginFailCount: 5,
        },
      },
      '总经理',
      'SUPER_ADMIN'
    );
    const pubGwAfter = await getPublicGatewayStatus();
    assert.strictEqual(pubGwAfter.wechatMiniapp.ready, true);
    assert.strictEqual(pubGwAfter.wechatMiniapp.phoneQuickLoginEnabled, true);
    assert.strictEqual(pubGwAfter.authPolicy.smsQuickLoginEnabled, true);

    const shiftPreview = await getShiftSettlementPreview();
    assert.ok(shiftPreview.grossSales >= 0, '日结试算营业额应可正常聚合');
    const shiftSaved: any = await createShiftSettlement({
      shiftDate: shiftPreview.shiftDate,
      operatorName: '财务主管',
      remark: '自动化验收日结单',
    });
    assert.ok(shiftSaved.settlement_no.startsWith('STL'), '日结对账单必须生成 STL 单号');

    const care = await getMemberCareAlerts(0);
    assert.ok(care.dormantCount >= 1, '存在余额或存酒雪茄会员时，0日窗口关怀列表应命中记录');
    console.log('   ✅ 微信小程序/一键登录可配置校验、日结交接班对账及关怀预警全部通过！\n');

    // ------------------------------------------------------------------
    // 测试 9：前端商品在线购藏闭环（储值密码直结 + 微信线上买单核销入窖）
    // ------------------------------------------------------------------
    console.log('▶ [测试 9] 前端商品在线购藏闭环（储值自购 + 微信待核单入窖）...');
    const teaProd = await db.get<any>("SELECT * FROM products WHERE sku_code = 'TEA-001'");
    assert.ok(teaProd && teaProd.stock_qty >= 2, 'TEA-001 必须存在且库存充足');
    const stockBeforeTea = Number(teaProd.stock_qty);

    // 9.1 错误支付密码应拦截且累积锁定次数
    let wrongPwdBlocked = false;
    try {
      await verifyMemberPayPasswordStrict(memberA, '000000');
    } catch {
      wrongPwdBlocked = true;
    }
    assert.strictEqual(wrongPwdBlocked, true, '错误6位支付密码必须被拒绝');

    // 9.2 正确密码校验后使用储值直接下单购藏并转入私藏
    await verifyMemberPayPasswordStrict(memberA, '123456');
    const balOrder = await executeOrderSettlement(memberA, {
      orderType: 'PRODUCT_BUY',
      items: [{ productId: teaProd.id, quantity: 1, consumeMode: 'INTO_CUSTODY' }],
      payChannel: 'BALANCE',
      operatorName: '会员线上自购',
    });
    assert.ok(balOrder.order?.order_no.startsWith('ORD'), '储值在线购藏应生成 ORD 订单');
    assert.strictEqual(balOrder.createdCustodies.length, 1, '储值购茶选择存入私藏后应即时建档入窖');

    // 9.3 提交微信线上购藏待核单（此时不应提前扣减库存）
    const onlineReq = await createOnlineOrderRequest({
      memberId: memberA,
      items: [{ productId: teaProd.id, quantity: 1, consumeMode: 'INTO_CUSTODY' }],
      payChannel: 'WECHAT',
      remark: '自测微信购藏',
    });
    assert.strictEqual(onlineReq.status, 'PENDING');
    const stockWhilePending = Number((await db.get<any>('SELECT stock_qty FROM products WHERE id = ?', [teaProd.id])).stock_qty);
    assert.strictEqual(stockWhilePending, stockBeforeTea - 1, '未核实微信收款前不得提前扣减线上单库存');

    // 9.4 财务核实收款并确认线上购藏单
    const confirmedOnline = await confirmOnlineOrder(onlineReq.id, '财务收银');
    assert.ok(confirmedOnline.order?.order_no.startsWith('ORD'), '核销线上单后必须转入正式订单');
    assert.strictEqual(confirmedOnline.createdCustodies.length, 1, '核销后应自动转入私藏窖仓');
    const stockAfterConfirm = Number((await db.get<any>('SELECT stock_qty FROM products WHERE id = ?', [teaProd.id])).stock_qty);
    assert.strictEqual(stockAfterConfirm, stockBeforeTea - 2, '两笔购藏全部确认后应准确扣减 2 件库存');
    console.log('   ✅ 前端商品在线购藏闭环（储值密码直结 + 微信购藏核销入窖）全部通过！\n');

    // ------------------------------------------------------------------
    // 测试 10：手机收银特殊消费品项（餐饮、茶室、棋牌室灵活计价与不扣实物库存）
    // ------------------------------------------------------------------
    console.log('▶ [测试 10] 手机收银特殊品项结算（餐饮 / 茶室 / 棋牌室灵活计价）...');
    const svcOrder = await executeOrderSettlement(memberA, {
      orderType: 'POS_CONSUME',
      payChannel: 'WECHAT',
      operatorName: '掌上收银测试',
      items: [
        {
          serviceCategory: 'DINING',
          customName: '「澜庭」1号厅定制私房宴',
          customPrice: 3680,
          quantity: 1,
          consumeMode: 'IN_STORE',
        },
        {
          serviceCategory: 'TEAROOM',
          customName: '私密茶室雅座 (2小时)',
          customPrice: 280,
          quantity: 2,
          consumeMode: 'IN_STORE',
        },
        {
          serviceCategory: 'MAHJONG',
          customName: '「竹韵」棋牌加时',
          customPrice: 260,
          quantity: 1,
          consumeMode: 'IN_STORE',
        },
      ],
    });
    assert.strictEqual(Number(svcOrder.order?.total_amount), 3680 + 560 + 260, '餐饮/茶室/棋牌特殊项总额计算必须精准');
    const svcItems = await db.all<any>('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', [svcOrder.order.id]);
    assert.strictEqual(svcItems.length, 3);
    assert.strictEqual(svcItems[0].category, 'DINING');
    assert.strictEqual(svcItems[1].category, 'TEAROOM');
    assert.strictEqual(svcItems[2].category, 'MAHJONG');
    const retailProductsAfterSvc = await db.all<any>("SELECT * FROM products WHERE sku_code LIKE 'SVC-%' AND status = 'ACTIVE'");
    assert.strictEqual(retailProductsAfterSvc.length, 0, '系统服务锚点 SKU 必须保持隐藏状态，不得污染零售目录');
    console.log('   ✅ 餐饮、茶室、棋牌室特殊消费品项灵活性结算校验全部通过！\n');

    // ------------------------------------------------------------------
    // 测试 11：微信 / 支付宝扫码支付闭环（主扫收款码 + 被扫付款码 + 幂等防重复核销）
    // ------------------------------------------------------------------
    console.log('▶ [测试 11] 微信/支付宝扫码收银闭环（主扫二维码核销 + 被扫付款码结算）...');
    // 重置回 SIMULATED 模式，避免沿用测试7写入的沙箱占位密钥
    await saveGatewayConfig(
      'WECHAT_PAY',
      {
        isEnabled: false,
        mode: 'SIMULATED',
        config: { staticQrUrl: '' },
      },
      '总经理',
      'SUPER_ADMIN'
    );
    await saveGatewayConfig(
      'ALIPAY',
      {
        isEnabled: false,
        mode: 'SIMULATED',
        config: { staticQrUrl: '' },
      },
      '总经理',
      'SUPER_ADMIN'
    );

    assert.strictEqual(detectAuthCodeChannel('134567890123456789'), 'WECHAT', '微信18位付款码识别');
    assert.strictEqual(detectAuthCodeChannel('281234567890123456'), 'ALIPAY', '支付宝付款码识别');
    assert.strictEqual(detectAuthCodeChannel('999999'), null);

    // 11.1 主扫创建待支付微信扫码单，并验证状态轮询与核销
    const qrPay = await createScanPayOrder({
      memberId: memberA,
      payChannel: 'WECHAT',
      payMode: 'NATIVE_QR',
      operatorName: '扫码收银台测试',
      orderPayload: {
        orderType: 'POS_CONSUME',
        payChannel: 'WECHAT',
        pointsToUse: 0,
        items: [{ productId: 1, quantity: 1, consumeMode: 'INTO_CUSTODY' }],
      },
    });
    assert.strictEqual(qrPay.status, 'PENDING_SCAN');
    assert.ok(String((qrPay as any).qrDataUrl).startsWith('data:image/png;base64,'), '必须生成可读收款二维码 DataURL');

    const stBefore = await getScanPayOrderStatus((qrPay as any).payOrderNo);
    assert.strictEqual(stBefore.status, 'PENDING');

    const confirmedQr = await confirmManualScanPayOrder((qrPay as any).payOrderNo, '扫码收银台测试');
    assert.strictEqual(confirmedQr.status, 'PAID');
    assert.ok(confirmedQr.order?.order_no, '核销后必须关联真实消费订单');

    // 幂等校验：同一笔已核销订单二次核销不得重复生成第二笔订单
    const confirmedAgain = await confirmManualScanPayOrder((qrPay as any).payOrderNo, '扫码收银台测试');
    assert.strictEqual(confirmedAgain.order?.id, confirmedQr.order?.id, '重复核销必须返回同一订单，禁止双扣');

    const stAfter = await getScanPayOrderStatus((qrPay as any).payOrderNo);
    assert.strictEqual(stAfter.status, 'PAID');
    assert.strictEqual(stAfter.order?.id, confirmedQr.order?.id);

    // 11.2 付款码渠道防混用 + 被扫即时入账 + 取消流程
    await assert.rejects(
      () =>
        createScanPayOrder({
          memberId: memberA,
          payChannel: 'WECHAT',
          payMode: 'AUTH_CODE',
          authCode: '281234567890123456',
          orderPayload: {
            orderType: 'POS_CONSUME',
            payChannel: 'WECHAT',
            items: [{ productId: 1, quantity: 1, consumeMode: 'IN_STORE' }],
          },
        }),
      /支付宝付款码/,
      '用支付宝付款码刷微信通道必须明确拦截'
    );

    const alipayBarRes = await createScanPayOrder({
      memberId: memberA,
      payChannel: 'ALIPAY',
      payMode: 'AUTH_CODE',
      authCode: '281234567890123456',
      operatorName: '扫码收银台测试',
      orderPayload: {
        orderType: 'POS_CONSUME',
        payChannel: 'ALIPAY',
        items: [{ productId: 2, quantity: 1, consumeMode: 'IN_STORE' }],
      },
    });
    assert.strictEqual(alipayBarRes.status, 'PAID', '模拟网关下支付宝被扫应直接完成原子结账');
    assert.ok((alipayBarRes as any).order?.order_no);

    const cancelablePay = await createScanPayOrder({
      memberId: memberA,
      payChannel: 'ALIPAY',
      payMode: 'NATIVE_QR',
      orderPayload: {
        orderType: 'POS_CONSUME',
        payChannel: 'ALIPAY',
        items: [{ productId: 2, quantity: 1, consumeMode: 'IN_STORE' }],
      },
    });
    await cancelScanPayOrder((cancelablePay as any).payOrderNo);
    const stCancelled = await getScanPayOrderStatus((cancelablePay as any).payOrderNo);
    assert.strictEqual(stCancelled.status, 'CANCELLED');
    console.log('   ✅ 微信/支付宝扫码支付闭环（主扫/被扫/幂等/防混用/取消）全部通过！\n');

    // ------------------------------------------------------------------
    // 最终步骤：清理自测过程中产生的临时数据，恢复生产环境纯净状态
    // ------------------------------------------------------------------
    await seedDatabase(true);
    const finalMemberCnt = Number((await db.get<any>('SELECT COUNT(*) as cnt FROM members')).cnt);
    assert.strictEqual(finalMemberCnt, 0, '测试收尾后数据库已恢复零体验数据纯净生产状态');

    console.log('🎉 全部生产环境准入测试 100% 通过，数据库已重置为纯净生产初始状态！');
  } finally {
    await closeDatabase();
  }
}

runAllTests().catch((err) => {
  console.error('❌ 自动化测试执行失败:', err);
  process.exit(1);
});
