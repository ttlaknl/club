import assert from 'node:assert';
import { seedDatabase } from '../db/seed';
import { db } from '../db/database';
import { hashRealPhone, isValidPhone, obfuscatePhone, restorePhone } from '../utils/phoneCipher';
import { hashPayPassword } from '../utils/security';
import { cancelBooking, createBooking, getVenueAvailability } from '../services/bookingService';
import {
  confirmPendingVerification,
  issueMemberDynamicCode,
  rechargeMember,
  refundOrder,
  scanDynamicCodeForOrder,
} from '../services/orderService';
import { getAdminFullReferralTree, getMemberDirectReferrals } from '../services/referralService';
import { transferAssetToMember } from '../services/transferService';

function registerTestMember(params: {
  memberNo: string;
  name: string;
  phone: string;
  payPassword: string;
  referrerId?: number | null;
}): number {
  const pwd = hashPayPassword(params.payPassword);
  let refPath = '/';
  if (params.referrerId) {
    const ref = db.prepare('SELECT id, referrer_path FROM members WHERE id = ?').get(params.referrerId) as any;
    if (ref) refPath = `${ref.referrer_path}${ref.id}/`;
  }
  const info = db
    .prepare(
      `INSERT INTO members (member_no, name, phone_obfuscated, phone_hash, phone_last3, level, pay_password_hash, pay_password_salt, referrer_id, referrer_path)
       VALUES (?, ?, ?, ?, ?, 'GOLD', ?, ?, ?, ?)`
    )
    .run(
      params.memberNo,
      params.name,
      obfuscatePhone(params.phone),
      hashRealPhone(params.phone),
      params.phone.slice(-3),
      pwd.hash,
      pwd.salt,
      params.referrerId || null,
      refPath
    );
  return Number(info.lastInsertRowid);
}

function runAllTests() {
  console.log('🚀 开始执行会所管理系统【生产环境准入】全流程自动化验证...\n');

  // 1. 初始化生产纯净数据库并校验无任何写死/体验会员数据
  seedDatabase(true);
  const initialMemberCnt = (db.prepare('SELECT COUNT(*) as cnt FROM members').get() as any).cnt;
  const initialOrderCnt = (db.prepare('SELECT COUNT(*) as cnt FROM orders').get() as any).cnt;
  const initialBookingCnt = (db.prepare('SELECT COUNT(*) as cnt FROM bookings').get() as any).cnt;
  const roleCnt = (db.prepare('SELECT COUNT(*) as cnt FROM role_configs').get() as any).cnt;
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
  const memberA = registerTestMember({
    memberNo: 'VIP-0001',
    name: '测试会员A',
    phone: '13812345001',
    payPassword: '123456',
    referrerId: null,
  });
  const memberB = registerTestMember({
    memberNo: 'VIP-0002',
    name: '测试会员B',
    phone: '13922334002',
    payPassword: '123456',
    referrerId: memberA,
  });
  const memberC = registerTestMember({
    memberNo: 'VIP-0003',
    name: '测试会员C',
    phone: '13655667003',
    payPassword: '123456',
    referrerId: memberB,
  });

  // 驗證储值联动营销活动自动赠送礼金、积分及实物礼品入窖
  const topupA = rechargeMember({
    memberId: memberA,
    principalAmount: 50000,
    paymentChannel: 'WECHAT',
    operatorName: '系统自测',
  });
  assert.strictEqual(topupA.balanceBonus, 8000, '储值5万应自动命中活动赠送8000礼金');
  assert.strictEqual(topupA.rewardPoints, 3500, '储值5万应自动命中活动赠送3500积分');
  assert.ok(topupA.giftSummary.includes('帕特加斯'), '储值5万应自动赠送实物雪茄入柜');

  rechargeMember({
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

  assert.throws(() => {
    createBooking({
      memberId: memberA,
      serviceType: 'DINING_WITH_MAHJONG',
      bookingDate: todayStr,
      timeSlot: 'DINNER',
      guestCount: 8,
      dietaryTags: ['海鲜过敏'],
      dietaryNotes: '测试当天订餐拦截',
    });
  }, /至少提前1天预订/);

  const bk1 = createBooking({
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

  const bk2 = createBooking({
    memberId: memberB,
    serviceType: 'MAHJONG_ONLY',
    bookingDate: futureDate,
    timeSlot: 'DINNER',
    guestCount: 4,
    dietaryTags: [],
    dietaryNotes: '',
  });
  assert.strictEqual((bk2.booking as any).venue_id, 2);

  assert.throws(() => {
    createBooking({
      memberId: memberC,
      serviceType: 'MAHJONG_ONLY',
      bookingDate: futureDate,
      timeSlot: 'DINNER',
      guestCount: 4,
      dietaryTags: [],
      dietaryNotes: '',
    });
  }, /2 桌棋牌均已订满/);

  const avail = getVenueAvailability(futureDate);
  assert.strictEqual(avail.slots.DINNER.availableMahjongCount, 0);

  const cancelRes = cancelBooking((bk1.booking as any).id);
  assert.match(cancelRes.message, /全额退还定金/);
  console.log('   ✅ 餐饮提前1天限制、2桌棋牌防撞单、饮食禁忌档案、定金冻结与退还验证通过！\n');

  // ------------------------------------------------------------------
  // 测试3：动态会员码 + 本人二次密码验证 + 自动存酒寄养 + 严格一级推荐积分与视野隔离
  // ------------------------------------------------------------------
  console.log('▶ [测试 3] 动态码二次密码扣款、自动存酒雪茄 & 严格一级推荐积分与视野隔离...');
  const aBefore = (db.prepare('SELECT points_balance FROM members WHERE id = ?').get(memberA) as any).points_balance;
  const bBefore = (db.prepare('SELECT points_balance FROM members WHERE id = ?').get(memberB) as any).points_balance;

  const dynCode = issueMemberDynamicCode(memberC);
  assert.ok(dynCode.token.startsWith(`MC:${memberC}:`));

  const scanRes = scanDynamicCodeForOrder({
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

  assert.throws(() => {
    confirmPendingVerification({
      verificationId: Number(scanRes.verificationId),
      memberId: memberC,
      payPassword: '999999',
    });
  }, /支付密码错误/);

  const paidRes = confirmPendingVerification({
    verificationId: Number(scanRes.verificationId),
    memberId: memberC,
    payPassword: '123456',
  });
  assert.strictEqual(paidRes.status, 'PAID');
  assert.strictEqual(paidRes.createdCustodies.length, 1, '应自动生成1条存酒记录');
  assert.strictEqual(paidRes.createdCigars.length, 1, '应自动生成1条雪茄寄养记录(25支)');

  const aAfter = (db.prepare('SELECT points_balance FROM members WHERE id = ?').get(memberA) as any).points_balance;
  const bAfter = (db.prepare('SELECT points_balance FROM members WHERE id = ?').get(memberB) as any).points_balance;

  assert.strictEqual(aAfter, aBefore, '严格一级分销：C消费，二级上级A绝不能获得积分！');
  assert.ok(bAfter > bBefore, `严格一级分销：直推人B必须获得一级推荐积分（增量: ${bAfter - bBefore}）`);

  const aRefs = getMemberDirectReferrals(memberA);
  assert.strictEqual(aRefs.directCount, 1);
  assert.strictEqual(aRefs.directFriends[0].name, '测试会员B');
  assert.strictEqual(aRefs.directFriends.some((f: any) => f.name === '测试会员C'), false, 'A绝不能看到B推荐的C');

  const fullTree = getAdminFullReferralTree();
  assert.strictEqual(fullTree[0].children[0].children[0].name, '测试会员C');

  refundOrder(Number((paidRes.order as any).id), '财务主管', '退单冲正验证');
  const bAfterRefund = (db.prepare('SELECT points_balance FROM members WHERE id = ?').get(memberB) as any).points_balance;
  assert.strictEqual(bAfterRefund, bBefore, '退单后B获得的一级推荐积分必须全额自动冲正');
  console.log('   ✅ 动态码二次验证扣款、自动寄存入柜、严格一级积分与视野隔离、退单积分冲正全部通过！\n');

  // ------------------------------------------------------------------
  // 测试4：会员资产转赠过户（余额 + 寄养雪茄）
  // ------------------------------------------------------------------
  console.log('▶ [测试 4] 会员资产转赠（储值余额 + 寄养雪茄拆分过户）...');
  const t1 = transferAssetToMember({
    senderId: memberA,
    receiverIdentifier: '13922334002',
    assetType: 'BALANCE',
    amountOrQty: 5000,
    greetingMessage: '祝商祺顺利',
    payPassword: '123456',
  });
  assert.strictEqual(t1.receiverName, '测试会员B');

  const aCigar = db.prepare('SELECT id FROM cigar_custodies WHERE member_id = ?').get(memberA) as any;
  const t2 = transferAssetToMember({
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
  // 最终步骤：清理自测过程中产生的临时数据，恢复生产环境纯净状态
  // ------------------------------------------------------------------
  seedDatabase(true);
  const finalMemberCnt = (db.prepare('SELECT COUNT(*) as cnt FROM members').get() as any).cnt;
  assert.strictEqual(finalMemberCnt, 0, '测试收尾后数据库已恢复零体验数据纯净生产状态');

  console.log('🎉 全部生产环境准入测试 100% 通过，数据库已重置为纯净生产初始状态！');
}

runAllTests();
