<template>
  <div style="display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap">
    <!-- 左侧：手持移动收银终端仿真机身（适配真实手机浏览器与案头双视角） -->
    <div
      style="
        width: 410px;
        background: #100e0b;
        color: #efe9de;
        border: 1.5px solid rgba(197, 160, 89, 0.45);
        border-radius: 16px;
        overflow: hidden;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
        flex-shrink: 0;
      "
    >
      <!-- 手机收银端顶部栏 -->
      <div
        style="
          padding: 16px 18px;
          background: linear-gradient(180deg, #1b1712 0%, #120f0c 100%);
          border-bottom: 1px solid rgba(197, 160, 89, 0.22);
          display: flex;
          justify-content: space-between;
          align-items: center;
        "
      >
        <div>
          <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; color: #e4cc97; letter-spacing: 2px">
            执事掌上收银台
          </div>
          <div style="font-family: var(--font-num); font-size: 10px; color: #9c9181; letter-spacing: 1.5px">
            MOBILE SCANNER &amp; DEPOSIT
          </div>
        </div>
        <span class="seal-pill">移动终端</span>
      </div>

      <div style="padding: 16px">
        <!-- 第一步：手机摄像头扫会员动态码 / 快捷识别 -->
        <div
          style="
            background: #181510;
            border: 1px solid rgba(197, 160, 89, 0.28);
            border-radius: 8px;
            padding: 14px;
            margin-bottom: 14px;
          "
        >
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
            <span style="font-family: var(--font-serif); font-size: 13px; color: #e4cc97; font-weight: 600">
              第一步：扫描贵宾动态会员码
            </span>
            <el-button size="small" type="primary" plain @click="toggleCamera">
              {{ cameraActive ? '关闭摄像头' : '唤起手机摄像头扫码' }}
            </el-button>
          </div>

          <!-- 真实手机摄像头预览取景框 -->
          <div
            v-if="cameraActive"
            style="
              position: relative;
              height: 170px;
              background: #080705;
              border: 1px solid #c5a059;
              border-radius: 6px;
              overflow: hidden;
              margin-bottom: 10px;
              display: flex;
              align-items: center;
              justify-content: center;
            "
          >
            <video ref="videoRef" autoplay playsinline style="width: 100%; height: 100%; object-fit: cover" />
            <div
              style="
                position: absolute;
                left: 12%;
                right: 12%;
                top: 50%;
                height: 1.5px;
                background: #c5a059;
                box-shadow: 0 0 10px #c5a059;
              "
            />
            <div style="position: absolute; bottom: 8px; font-size: 11px; color: #e4cc97; background: rgba(0,0,0,0.65); padding: 2px 10px; border-radius: 4px">
              请将贵宾手机上的动态会员码对准取景框
            </div>
          </div>

          <!-- 扫码输入与会员检索 -->
          <div style="display: flex; gap: 6px; margin-bottom: 8px">
            <el-input
              v-model="scanTokenInput"
              size="small"
              placeholder="扫描或输入贵宾手机端出示的 MC:... 60秒动态码"
              clearable
              @keyup.enter="handleInspectToken()"
            />
            <el-button size="small" type="primary" @click="handleInspectToken()">识别动态码</el-button>
          </div>

          <div style="display: flex; gap: 6px">
            <el-input
              v-model="memberQueryInput"
              size="small"
              placeholder="或输入会员手机号 / VIP会籍编号查询入金"
              clearable
              @keyup.enter="handleLookupByQuery()"
            />
            <el-button size="small" plain @click="handleLookupByQuery()">查询会员</el-button>
          </div>

          <!-- 已识别的贵宾信息卡片 -->
          <div
            v-if="scannedMember"
            style="
              margin-top: 12px;
              padding: 10px 12px;
              background: linear-gradient(135deg, #262017 0%, #19150f 100%);
              border: 1px solid #c5a059;
              border-radius: 6px;
            "
          >
            <div style="display: flex; justify-content: space-between; align-items: center">
              <div>
                <span style="font-family: var(--font-serif); font-size: 15px; font-weight: 600; color: #fff">
                  {{ scannedMember.name }}
                </span>
                <span class="seal-pill" style="margin-left: 6px; font-size: 10px">
                  {{ scannedMember.level === 'BLACK' ? '黑金会籍' : '金卡会籍' }}
                </span>
              </div>
              <span style="font-family: var(--font-num); font-size: 11px; color: #c5a059">
                {{ scannedMember.memberNo }}
              </span>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 8px; font-size: 11px">
              <div>
                <div style="color: #9c9181">储值可用</div>
                <div style="font-family: var(--font-num); font-size: 14px; font-weight: 700; color: #e4cc97">
                  ¥{{ scannedMember.totalBalance.toLocaleString() }}
                </div>
              </div>
              <div>
                <div style="color: #9c9181">礼遇积分</div>
                <div style="font-family: var(--font-num); font-size: 14px; font-weight: 700; color: #fff">
                  {{ scannedMember.pointsBalance.toLocaleString() }}
                </div>
              </div>
              <div>
                <div style="color: #9c9181">授信可用</div>
                <div style="font-family: var(--font-num); font-size: 14px; font-weight: 700; color: #fff">
                  ¥{{ scannedMember.creditAvailable.toLocaleString() }}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 第二步：选择手机业务模式（扫码收银消费 vs 扫码储值入金） -->
        <div
          style="
            display: grid;
            grid-template-columns: 1fr 1fr;
            background: #181510;
            border: 1px solid rgba(197, 160, 89, 0.25);
            border-radius: 6px;
            padding: 3px;
            margin-bottom: 14px;
          "
        >
          <div
            @click="mobileTab = 'BILL'"
            style="text-align: center; padding: 8px 0; font-size: 12px; cursor: pointer; border-radius: 4px; font-weight: 600"
            :style="{
              background: mobileTab === 'BILL' ? '#c5a059' : 'transparent',
              color: mobileTab === 'BILL' ? '#120f0c' : '#a89f90',
            }"
          >
            手机扫码收银
          </div>
          <div
            @click="mobileTab = 'DEPOSIT'"
            style="text-align: center; padding: 8px 0; font-size: 12px; cursor: pointer; border-radius: 4px; font-weight: 600"
            :style="{
              background: mobileTab === 'DEPOSIT' ? '#c5a059' : 'transparent',
              color: mobileTab === 'DEPOSIT' ? '#120f0c' : '#a89f90',
            }"
          >
            手机扫码入金 (储值)
          </div>
        </div>

        <!-- 模式 A：手机扫码消费收银 -->
        <div v-if="mobileTab === 'BILL'">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
            <el-radio-group v-model="mobileOrderType" size="small">
              <el-radio-button value="POS_CONSUME">常规收银</el-radio-button>
              <el-radio-button value="POINTS_EXCHANGE">积分全额兑换</el-radio-button>
            </el-radio-group>
            <span style="font-size: 11px; color: #9c9181">
              {{ pointsRule.points_to_rmb_rate || 1 }} 积分=¥1 (限{{ pointsRule.max_deduct_percent ?? 10 }}%)
            </span>
          </div>

          <div style="font-size: 11px; color: #9c9181; margin-bottom: 6px">点选消费项目加入掌上账单：</div>
          <div style="max-height: 185px; overflow-y: auto; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 12px">
            <div
              v-for="p in displayMobileProducts"
              :key="p.id"
              @click="addMobileCart(p)"
              style="
                background: #181510;
                border: 1px solid rgba(197, 160, 89, 0.18);
                border-radius: 6px;
                padding: 8px 10px;
                cursor: pointer;
              "
            >
              <div style="font-size: 12px; font-weight: 600; color: #efe9de; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">
                {{ p.name }}
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px">
                <span style="font-family: var(--font-num); font-size: 13px; color: #e4cc97; font-weight: 700">
                  {{ mobileOrderType === 'POINTS_EXCHANGE' ? `${p.points_price} 积分` : `¥${p.price}` }}
                </span>
                <span style="font-size: 10px; color: #9c9181">＋入单</span>
              </div>
            </div>
          </div>

          <!-- 已选清单 -->
          <div
            v-if="mobileCart.length"
            style="background: #181510; border-radius: 6px; padding: 10px; margin-bottom: 12px; border: 1px solid rgba(197,160,89,0.2)"
          >
            <div
              v-for="(item, idx) in mobileCart"
              :key="item.productId"
              style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; padding: 4px 0"
            >
              <span style="color: #efe9de">{{ item.name }} × {{ item.quantity }}</span>
              <div>
                <span style="font-family: var(--font-num); color: #e4cc97; margin-right: 8px">
                  {{ mobileOrderType === 'POINTS_EXCHANGE' ? `${(item.pointsPrice || 0) * item.quantity} 分` : `¥${(item.price * item.quantity).toLocaleString()}` }}
                </span>
                <span style="color: #d96b5c; cursor: pointer" @click="mobileCart.splice(idx, 1)">移除</span>
              </div>
            </div>

            <div
              v-if="mobileOrderType === 'POS_CONSUME' && scannedMember?.confirmedBookings?.length"
              style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed rgba(197,160,89,0.18)"
            >
              <div style="font-size: 11px; color: #9c9181; margin-bottom: 4px">核销预订冻结定金</div>
              <el-select v-model="mobileBookingId" clearable placeholder="不关联预订定金" size="small" style="width: 100%">
                <el-option
                  v-for="bk in scannedMember.confirmedBookings"
                  :key="bk.id"
                  :label="`${bk.booking_date} ${bk.time_slot} · 冻 ¥${bk.deposit_amount}`"
                  :value="bk.id"
                />
              </el-select>
            </div>

            <div
              v-if="mobileOrderType === 'POS_CONSUME' && scannedMember && Number(pointsRule.points_to_rmb_rate) > 0"
              style="margin-top: 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px"
            >
              <span style="font-size: 11px; color: #9c9181">积分抵扣 (可用 {{ scannedMember.pointsBalance || 0 }})</span>
              <el-input-number v-model="mobilePointsToUse" :min="0" :step="10" size="small" style="width: 110px" />
            </div>

            <div
              v-if="mobilePreview && mobileOrderType === 'POS_CONSUME'"
              style="font-size: 11px; color: #b7a991; margin-top: 6px; display: flex; justify-content: space-between"
            >
              <span>定金抵扣 ¥{{ mobilePreview.depositAppliedAmount || 0 }} · 积分抵 ¥{{ mobilePreview.pointsDiscountAmount || 0 }}</span>
              <span v-if="mobilePreview.depositRefundAmount > 0" style="color: #6cc48c">退多余定金 ¥{{ mobilePreview.depositRefundAmount }}</span>
            </div>

            <div style="border-top: 1px dashed rgba(197,160,89,0.2); margin-top: 8px; padding-top: 8px; display: flex; justify-content: space-between; align-items: baseline">
              <span style="font-size: 12px; color: #9c9181">{{ mobileOrderType === 'POINTS_EXCHANGE' ? '合计消耗积分' : '实付折后净额' }}</span>
              <span style="font-family: var(--font-num); font-size: 20px; font-weight: 700; color: #e4cc97">
                {{ mobileOrderType === 'POINTS_EXCHANGE' ? `${mobilePointsTotal} 积分` : `¥${mobilePayableAmount.toLocaleString()}` }}
              </span>
            </div>
          </div>

          <div v-if="mobileOrderType === 'POS_CONSUME'" style="margin-bottom: 10px">
            <div style="font-size: 11px; color: #9c9181; margin-bottom: 4px">结算方式</div>
            <el-radio-group v-model="mobilePayChannel" size="small">
              <el-radio-button value="BALANCE">储值余额</el-radio-button>
              <el-radio-button value="CREDIT">贵宾挂账</el-radio-button>
              <el-radio-button value="WECHAT">微信</el-radio-button>
              <el-radio-button value="ALIPAY">支付宝</el-radio-button>
            </el-radio-group>
          </div>

          <div style="margin-bottom: 10px">
            <div style="font-size: 11px; color: #9c9181; margin-bottom: 4px">二次密码核验方式</div>
            <el-radio-group v-model="verifyMode" size="small">
              <el-radio-button value="MOBILE_POPUP">推送会员手机输密</el-radio-button>
              <el-radio-button value="POS_KEYPAD">当面输入6位密码</el-radio-button>
            </el-radio-group>
          </div>

          <div v-if="verifyMode === 'POS_KEYPAD'" style="margin-bottom: 10px">
            <el-input
              v-model="keypadPwd"
              type="password"
              maxlength="6"
              show-password
              size="small"
              placeholder="请贵宾输入6位支付密码"
            />
          </div>

          <el-button
            type="primary"
            style="width: 100%; height: 40px; font-weight: 700; letter-spacing: 1px"
            :disabled="!mobileCart.length || !scanTokenInput"
            @click="submitMobileBill"
          >
            {{ mobileOrderType === 'POINTS_EXCHANGE' ? `扫码确认积分兑换 (${mobilePointsTotal} 分)` : `扫码发起收银核销 (¥${mobilePayableAmount.toLocaleString()})` }}
          </el-button>

          <div
            v-if="pendingVerifId"
            style="margin-top: 10px; padding: 10px; background: #261f12; border: 1px solid #c5a059; border-radius: 6px; font-size: 12px; color: #e4cc97"
          >
            已向贵宾手机推送扣款授权弹窗 (#{{ pendingVerifId }})，等待贵宾输入密码确认...
          </div>
        </div>

        <!-- 模式 B：手机扫码储值入金（联动营销活动） -->
        <div v-else>
          <div style="font-size: 11px; color: #9c9181; margin-bottom: 6px">
            选择储值入金活动档位（自动派发礼金 / 积分 / 实物赠礼）：
          </div>
          <div style="display: grid; grid-template-columns: 1fr; gap: 8px; margin-bottom: 12px">
            <div
              v-for="camp in rechargeCampaigns"
              :key="camp.id"
              @click="selectDepositCampaign(camp)"
              style="
                padding: 10px 12px;
                border-radius: 6px;
                cursor: pointer;
                border: 1px solid;
              "
              :style="{
                borderColor: depositForm.campaignId === camp.id ? '#c5a059' : 'rgba(197,160,89,0.2)',
                background: depositForm.campaignId === camp.id ? 'rgba(197,160,89,0.16)' : '#181510',
              }"
            >
              <div style="display: flex; justify-content: space-between; align-items: center">
                <span style="font-family: var(--font-serif); font-weight: 600; font-size: 13px; color: #e4cc97">
                  {{ camp.title }}
                </span>
                <span style="font-family: var(--font-num); font-size: 16px; font-weight: 700; color: #fff">
                  ¥{{ Number(camp.threshold_amount).toLocaleString() }}
                </span>
              </div>
              <div style="font-size: 11px; color: #b7a990; margin-top: 4px">
                赠礼金 ¥{{ camp.bonus_cash }}
                <span v-if="camp.bonus_points > 0"> · 赠 {{ camp.bonus_points }} 积分</span>
                <span v-if="camp.gift_name"> · 赠「{{ camp.gift_name }} × {{ camp.gift_qty }}」</span>
              </div>
            </div>
          </div>

          <div style="margin-bottom: 10px">
            <div style="font-size: 11px; color: #9c9181; margin-bottom: 4px">入金金额 (CNY)</div>
            <el-input-number v-model="depositForm.principalAmount" :min="100" :step="5000" style="width: 100%" />
          </div>

          <div style="margin-bottom: 14px">
            <div style="font-size: 11px; color: #9c9181; margin-bottom: 4px">现场收款方式</div>
            <el-radio-group v-model="depositForm.paymentChannel" size="small">
              <el-radio-button value="WECHAT">微信收款</el-radio-button>
              <el-radio-button value="ALIPAY">支付宝</el-radio-button>
              <el-radio-button value="POS">银联POS机</el-radio-button>
            </el-radio-group>
          </div>

          <el-button
            type="primary"
            style="width: 100%; height: 40px; font-weight: 700; letter-spacing: 1px"
            :disabled="!scannedMember"
            @click="submitMobileDeposit"
          >
            确认扫码入金 ¥{{ Number(depositForm.principalAmount).toLocaleString() }}
          </el-button>
        </div>
      </div>
    </div>

    <!-- 右侧：手机收银与现场入金实时流水看板 -->
    <div style="flex: 1; min-width: 380px">
      <el-card shadow="never" style="margin-bottom: 18px">
        <template #header>
          <div style="display: flex; justify-content: space-between; align-items: center">
            <span style="font-weight: 600; letter-spacing: 1px">手机收银端使用说明与多端协同</span>
            <span class="seal-pill">支持手机浏览器直接使用</span>
          </div>
        </template>
        <div style="font-size: 13px; color: var(--ink-primary); line-height: 1.8">
          1. <strong>扫动态会员码识别贵宾</strong>：执事可使用手机摄像头扫描贵宾出示的 60 秒动态码（或点击左侧「扫贵宾码」模拟按钮），即时调取贵宾会籍等级、储值结余与可用积分。<br />
          2. <strong>掌上扫码收银</strong>：在包厢或茶席旁直接点选消费品项，支持推送至贵宾手机端弹窗输入 6 位支付密码完成扣款，无需贵宾移步前台。<br />
          3. <strong>掌上扫码入金（储值）</strong>：扫描贵宾会员码后，可直接选择后台「活动管理」配置的储值档位完成入金，系统自动派发<strong>赠送礼金、赠送积分及实物赠礼（自动入库至会员私藏酒茶窖/雪茄柜）</strong>。
        </div>
      </el-card>

      <el-card shadow="never">
        <template #header>
          <span style="font-weight: 600; letter-spacing: 1px">近期移动收银与消费交割记录</span>
        </template>
        <el-table :data="recentOrders" size="small" stripe>
          <el-table-column prop="order_no" label="单号" width="155" />
          <el-table-column prop="member_name" label="贵宾" width="95" />
          <el-table-column label="消费内容" min-width="180">
            <template #default="{ row }">
              <span v-for="it in row.items" :key="it.id" style="margin-right: 8px">
                {{ it.product_name }}×{{ it.quantity }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="金额" width="105">
            <template #default="{ row }">
              <strong style="font-family: var(--font-num)">¥{{ row.total_amount.toLocaleString() }}</strong>
            </template>
          </el-table-column>
          <el-table-column prop="pay_status" label="状态" width="90" />
          <el-table-column prop="created_at" label="时间" width="150" />
        </el-table>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

const members = ref<any[]>([]);
const products = ref<any[]>([]);
const campaigns = ref<any[]>([]);
const recentOrders = ref<any[]>([]);
const pointsRule = ref<any>({ points_to_rmb_rate: 1, max_deduct_percent: 10 });

const scanTokenInput = ref('');
const memberQueryInput = ref('');
const scannedMember = ref<any>(null);
const mobileTab = ref<'BILL' | 'DEPOSIT'>('BILL');

// 摄像头扫码
const cameraActive = ref(false);
const videoRef = ref<HTMLVideoElement | null>(null);
let mediaStream: MediaStream | null = null;

// 手机点单收银
const mobileOrderType = ref<'POS_CONSUME' | 'POINTS_EXCHANGE'>('POS_CONSUME');
const mobilePayChannel = ref<'BALANCE' | 'CREDIT' | 'WECHAT' | 'ALIPAY'>('BALANCE');
const mobileBookingId = ref<number | undefined>(undefined);
const mobilePointsToUse = ref(0);
const mobilePreview = ref<any>(null);
const mobileCart = ref<any[]>([]);
const verifyMode = ref<'MOBILE_POPUP' | 'POS_KEYPAD'>('MOBILE_POPUP');
const keypadPwd = ref('');
const pendingVerifId = ref<number | null>(null);
let pollTimer: any = null;

// 手机扫码入金
const depositForm = ref({
  campaignId: undefined as number | undefined,
  principalAmount: 30000,
  paymentChannel: 'WECHAT',
});

const displayMobileProducts = computed(() =>
  mobileOrderType.value === 'POINTS_EXCHANGE'
    ? products.value.filter((p) => Number(p.points_price) > 0)
    : products.value
);

const rechargeCampaigns = computed(() =>
  campaigns.value.filter((c) => c.campaign_type === 'RECHARGE_PROMO' && c.is_active === 1)
);

const mobileTotal = computed(() =>
  mobileCart.value.reduce((sum, it) => sum + it.price * it.quantity, 0)
);

const mobilePointsTotal = computed(() =>
  mobileCart.value.reduce((sum, it) => sum + (Number(it.pointsPrice) || 0) * it.quantity, 0)
);

const mobilePayableAmount = computed(() => {
  if (mobilePreview.value && mobileOrderType.value === 'POS_CONSUME') {
    return Number(mobilePreview.value.actualPaidAmount ?? mobileTotal.value);
  }
  return mobileTotal.value;
});

async function refreshMobilePreview() {
  if (!scannedMember.value?.memberId || mobileCart.value.length === 0) {
    mobilePreview.value = null;
    return;
  }
  try {
    mobilePreview.value = await api.previewOrder({
      memberId: scannedMember.value.memberId,
      orderType: mobileOrderType.value,
      pointsToUse: mobileOrderType.value === 'POS_CONSUME' ? mobilePointsToUse.value : 0,
      bookingId: mobileOrderType.value === 'POS_CONSUME' ? mobileBookingId.value : undefined,
      items: mobileCart.value.map((x) => ({ productId: x.productId, quantity: x.quantity })),
    });
  } catch {
    mobilePreview.value = null;
  }
}

watch(mobileOrderType, () => {
  mobileCart.value = [];
  mobilePointsToUse.value = 0;
  mobileBookingId.value = undefined;
  mobilePreview.value = null;
});

watch(
  [() => scannedMember.value?.memberId, mobileCart, mobileBookingId, mobilePointsToUse],
  () => {
    refreshMobilePreview();
  },
  { deep: true }
);

async function loadAll() {
  const [mems, prods, camps, ords, rule] = await Promise.all([
    api.getMembers(),
    api.getProducts(),
    api.getCampaigns(),
    api.getOrders(),
    api.getPointsRule().catch(() => ({ points_to_rmb_rate: 1, max_deduct_percent: 10 })),
  ]);
  members.value = mems as any;
  products.value = prods as any;
  campaigns.value = camps as any;
  recentOrders.value = (ords as any[]).slice(0, 10);
  pointsRule.value = rule;

  if (rechargeCampaigns.value.length > 0 && !depositForm.value.campaignId) {
    selectDepositCampaign(rechargeCampaigns.value[0]);
  }
}

async function handleInspectToken() {
  if (!scanTokenInput.value.trim()) {
    ElMessage.warning('请扫描或输入贵宾出示的60秒动态会员码');
    return;
  }
  try {
    const res: any = await api.inspectMemberCode({
      dynamicToken: scanTokenInput.value.trim(),
    });
    scannedMember.value = res;
    scanTokenInput.value = res.token || scanTokenInput.value.trim();
    ElMessage.success(`已核验动态码：${res.name}（${res.memberNo}）`);
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleLookupByQuery(queryOverride?: string) {
  const q = (queryOverride ?? memberQueryInput.value).trim();
  if (!q) {
    ElMessage.warning('请输入会员手机号、姓名或 VIP 会籍编号');
    return;
  }
  try {
    const res: any = await api.inspectMemberCode({
      memberQuery: q,
    });
    scannedMember.value = res;
    ElMessage.success(`已定位贵宾档案：${res.name}（${res.memberNo}）`);
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function toggleCamera() {
  if (cameraActive.value) {
    stopCamera();
    return;
  }
  try {
    cameraActive.value = true;
    mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (videoRef.value) {
      videoRef.value.srcObject = mediaStream;
    }
  } catch {
    cameraActive.value = false;
    ElMessage.info('当前设备未检测到可用摄像头，请使用扫码枪或输入动态码');
  }
}

function stopCamera() {
  cameraActive.value = false;
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
}

function addMobileCart(p: any) {
  const existing = mobileCart.value.find((x) => x.productId === p.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    mobileCart.value.push({
      productId: p.id,
      name: p.name,
      price: p.price,
      pointsPrice: p.points_price || 0,
      quantity: 1,
      consumeMode: p.support_custody === 1 ? 'INTO_CUSTODY' : 'IN_STORE',
    });
  }
}

async function submitMobileBill() {
  if (!scanTokenInput.value.trim()) {
    ElMessage.warning('储值扣款须扫描贵宾实时出示的 60 秒动态会员码 (MC:...)');
    return;
  }
  try {
    const isPointsExchange = mobileOrderType.value === 'POINTS_EXCHANGE';
    const res: any = await api.scanAndBill({
      dynamicToken: scanTokenInput.value.trim(),
      verifyMode: verifyMode.value,
      payPassword: keypadPwd.value,
      orderPayload: {
        orderType: mobileOrderType.value,
        payChannel: isPointsExchange ? 'POINTS' : mobilePayChannel.value,
        pointsToUse: isPointsExchange ? 0 : mobilePointsToUse.value,
        bookingId: isPointsExchange ? undefined : mobileBookingId.value,
        items: mobileCart.value,
      },
    });

    if (res.status === 'PAID') {
      ElMessage.success(`手机收银完成！单号 ${res.order.order_no}`);
      mobileCart.value = [];
      keypadPwd.value = '';
      scanTokenInput.value = '';
      mobileBookingId.value = undefined;
      mobilePointsToUse.value = 0;
      mobilePreview.value = null;
      if (scannedMember.value?.memberNo) {
        await handleLookupByQuery(scannedMember.value.memberNo);
      }
      await loadAll();
    } else if (res.status === 'AWAITING_MEMBER_PASSWORD') {
      pendingVerifId.value = res.verificationId;
      startPolling(res.verificationId);
    }
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function startPolling(verifId: number) {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const st: any = await api.getVerificationStatus(verifId);
      if (st.status === 'CONFIRMED') {
        clearInterval(pollTimer);
        pendingVerifId.value = null;
        mobileCart.value = [];
        scanTokenInput.value = '';
        mobileBookingId.value = undefined;
        mobilePointsToUse.value = 0;
        mobilePreview.value = null;
        ElMessage.success(`贵宾手机端已输入密码确认！单号 ${st.order?.order_no} 收银完成`);
        if (scannedMember.value?.memberNo) {
          await handleLookupByQuery(scannedMember.value.memberNo);
        }
        await loadAll();
      } else if (st.status === 'CANCELLED' || st.status === 'EXPIRED') {
        clearInterval(pollTimer);
        pendingVerifId.value = null;
        ElMessage.warning('贵宾已取消或超时未确认');
      }
    } catch {
      clearInterval(pollTimer);
    }
  }, 2000);
}

function selectDepositCampaign(camp: any) {
  depositForm.value.campaignId = camp.id;
  depositForm.value.principalAmount = camp.threshold_amount;
}

async function submitMobileDeposit() {
  if (!scannedMember.value) {
    ElMessage.warning('请先扫描会员码或查询定位贵宾');
    return;
  }
  try {
    const res: any = await api.mobileDeposit({
      memberId: scannedMember.value.memberId,
      principalAmount: depositForm.value.principalAmount,
      campaignId: depositForm.value.campaignId,
      paymentChannel: depositForm.value.paymentChannel,
    });
    ElMessage.success(
      `入金成功！最新储值总额 ¥${Number(res.totalBalance).toLocaleString()}${
        res.rewardPoints ? `，获赠积分 ${res.rewardPoints}` : ''
      }${res.giftSummary ? `，${res.giftSummary}` : ''}`
    );
    if (scannedMember.value?.memberNo) {
      await handleLookupByQuery(scannedMember.value.memberNo);
    }
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

onMounted(loadAll);
onUnmounted(() => {
  stopCamera();
  if (pollTimer) clearInterval(pollTimer);
});
</script>
