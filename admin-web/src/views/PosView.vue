<template>
  <div>
    <el-row :gutter="18">
      <!-- 左侧：商品与服务点单区 -->
      <el-col :span="14">
        <el-card shadow="never" style="margin-bottom: 18px">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap">
              <span style="font-weight: 600; letter-spacing: 1px">会所甄选名录（按品类动态筛选）</span>
              <el-radio-group v-model="activeCat" size="small">
                <el-radio-button value="ALL">全部</el-radio-button>
                <el-radio-button v-for="cat in categories" :key="cat.code" :value="cat.code">
                  {{ cat.name }}
                </el-radio-button>
              </el-radio-group>
            </div>
          </template>

          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px">
            <div
              v-for="p in filteredProducts"
              :key="p.id"
              style="border: 1px solid var(--border-stone); border-radius: 4px; padding: 10px 12px; cursor: pointer; background: #f9f6ef; transition: all 0.2s"
              @click="addToCart(p)"
            >
              <div style="display: flex; justify-content: space-between; align-items: center">
                <span style="font-size: 10px; letter-spacing: 1px; padding: 1px 5px; border: 1px solid #c5a059; color: #8c6928">
                  {{ categoryNameMap[p.category] || p.category }}
                </span>
                <span style="font-size: 11px; color: var(--ink-secondary)">库藏 {{ p.stock_qty }} {{ p.unit }}</span>
              </div>
              <div style="font-family: var(--font-serif); font-weight: 600; margin-top: 6px; font-size: 13px; line-height: 1.3">{{ p.name }}</div>
              <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 2px">{{ p.vintage_or_origin }}</div>
              <div style="margin-top: 8px; display: flex; justify-content: space-between; align-items: center">
                <span style="font-family: var(--font-num); color: #8c6928; font-weight: 700; font-size: 15px">
                  ¥{{ p.price.toLocaleString() }}
                  <small v-if="p.points_price > 0" style="font-size: 10px; font-weight: 500; margin-left: 4px; color: #7a6f5d">
                    / {{ p.points_price }}分
                  </small>
                </span>
                <el-button size="small" type="primary" plain>入单</el-button>
              </div>
            </div>
          </div>
        </el-card>
      </el-col>

      <!-- 右侧：动态会员码扫码结算与二次密码验证台 -->
      <el-col :span="10">
        <el-card shadow="never">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 600; letter-spacing: 1px">执事收银台 · 动态码与双因子核验</span>
              <span style="font-size: 11px; color: var(--ink-secondary); font-family: var(--font-num)">DUAL-AUTH POS</span>
            </div>
          </template>

          <el-table :data="cart" size="small" empty-text="请从左侧名录点选贵宾消费品项" style="margin-bottom: 14px">
            <el-table-column prop="name" label="品项" min-width="110" />
            <el-table-column label="数量" width="110">
              <template #default="{ row }">
                <el-input-number v-model="row.quantity" :min="1" :max="99" size="small" style="width: 90px" />
              </template>
            </el-table-column>
            <el-table-column label="席间/入库" width="115">
              <template #default="{ row }">
                <el-select v-model="row.consumeMode" size="small">
                  <el-option label="席间堂食" value="IN_STORE" />
                  <el-option label="礼盒携归" value="TAKEAWAY" />
                  <el-option v-if="row.supportCustody" label="入窖寄养" value="INTO_CUSTODY" />
                </el-select>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="55">
              <template #default="{ $index }">
                <el-button type="danger" link size="small" @click="cart.splice($index, 1)">移除</el-button>
              </template>
            </el-table-column>
          </el-table>

          <div style="background: #181410; color: #f5efe4; padding: 12px 16px; border-radius: 4px; margin-bottom: 14px; border: 1px solid rgba(197, 160, 89, 0.35)">
            <div style="display: flex; justify-content: space-between; align-items: baseline">
              <span style="font-size: 12px; letter-spacing: 1.5px; color: #b7a990">
                {{ orderMode === 'POINTS_EXCHANGE' ? '所需积分总额' : '账单原价合计' }}
              </span>
              <span style="font-family: var(--font-num); color: var(--brass-soft); font-size: 20px; font-weight: 700">
                <template v-if="orderMode === 'POINTS_EXCHANGE'">{{ totalExchangePoints.toLocaleString() }} 积分</template>
                <template v-else>¥ {{ totalAmount.toLocaleString() }}</template>
              </span>
            </div>
            <div v-if="previewCalc && orderMode === 'POS_CONSUME'" style="margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(197,160,89,0.25); font-size: 11.5px; color: #ded6c8; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px">
              <span v-if="previewCalc.pointsDeductAmount > 0">积分抵 ¥{{ previewCalc.pointsDeductAmount }}</span>
              <span v-if="previewCalc.depositAppliedAmount > 0" style="color: #82c897">定金抵 ¥{{ previewCalc.depositAppliedAmount }}</span>
              <span style="margin-left: auto; font-weight: 700; color: var(--brass-soft)">
                折后实付 ¥{{ previewCalc.payableAmount.toLocaleString() }}
              </span>
            </div>
          </div>

          <el-form label-width="105px" size="small">
            <el-form-item label="业务模式">
              <el-radio-group v-model="orderMode" @change="onOrderModeChange">
                <el-radio-button value="POS_CONSUME">常规消费 / 积分抵扣</el-radio-button>
                <el-radio-button value="POINTS_EXCHANGE" :disabled="!canPointsExchange">积分全额兑礼</el-radio-button>
              </el-radio-group>
            </el-form-item>
            <el-form-item label="结算账户" v-if="orderMode === 'POS_CONSUME'">
              <el-select v-model="payChannel" style="width: 100%">
                <el-option label="会员储值金扣款（须动态码+6位密码）" value="BALANCE" />
                <el-option label="董事白名单挂账（须动态码+6位密码）" value="CREDIT_TAB" />
                <el-option label="微信扫码支付（主扫收款码 / 扫付款码）" value="WECHAT" />
                <el-option label="支付宝扫码支付（主扫收款码 / 扫付款码）" value="ALIPAY" />
                <el-option label="现金 / 银行卡POS实收" value="CASH" />
              </el-select>
            </el-form-item>
            <el-form-item label="礼遇积分抵扣" v-if="orderMode === 'POS_CONSUME'">
              <el-input-number
                v-model="pointsToUse"
                :min="0"
                :step="100"
                :disabled="pointsRule.is_active !== 1 || pointsRule.points_to_rmb_rate <= 0"
                @change="refreshPreview"
              />
              <span style="margin-left: 8px; font-size: 11px; color: var(--ink-secondary)">
                <template v-if="pointsRule.is_active === 1 && pointsRule.points_to_rmb_rate > 0">
                  （1 积分抵 ¥{{ pointsRule.points_to_rmb_rate }} · 最高抵 {{ Math.round((pointsRule.max_deduct_percent || 0) * 100) }}%）
                </template>
                <template v-else>（积分抵扣已停用）</template>
              </span>
            </el-form-item>
            <el-form-item label="60秒动态令牌">
              <div style="display: flex; gap: 6px; width: 100%">
                <el-input
                  v-model="dynamicToken"
                  placeholder="扫描贵宾手机出示的 MC:... 动态码"
                  clearable
                  @keyup.enter="inspectPosMember"
                />
                <el-button @click="inspectPosMember">识码</el-button>
              </div>
              <div v-if="inspectedMember" style="font-size: 11px; color: #4f7842; margin-top: 4px">
                已识别：{{ inspectedMember.name }}（余额 ¥{{ inspectedMember.totalBalance.toLocaleString() }} · 积分 {{ inspectedMember.pointsBalance.toLocaleString() }}）
              </div>
            </el-form-item>
            <el-form-item label="核销关联预订" v-if="inspectedMember?.confirmedBookings?.length && orderMode === 'POS_CONSUME'">
              <el-select v-model="selectedBookingId" clearable style="width: 100%" placeholder="可选：关联预订并自动抵扣冻结定金" @change="refreshPreview">
                <el-option
                  v-for="b in inspectedMember.confirmedBookings"
                  :key="b.id"
                  :label="`${b.booking_date} ${b.time_slot === 'LUNCH' ? '午席' : '晚席'} · ${b.venue_name}${b.deposit_status === 'FROZEN' ? ` (可抵定金¥${b.deposit_amount})` : ''}`"
                  :value="b.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item
              label="二次核验方式"
              v-if="orderMode === 'POINTS_EXCHANGE' || payChannel === 'BALANCE' || payChannel === 'CREDIT_TAB'"
            >
              <el-radio-group v-model="verifyMode">
                <el-radio value="MOBILE_POPUP">推送贵宾手机端弹窗授权</el-radio>
                <el-radio value="POS_KEYPAD">案头密码键盘本人盲输</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item
              label="6位支付密码"
              v-if="verifyMode === 'POS_KEYPAD' && (orderMode === 'POINTS_EXCHANGE' || payChannel === 'BALANCE' || payChannel === 'CREDIT_TAB')"
            >
              <el-input v-model="keypadPwd" type="password" maxlength="6" show-password placeholder="请由贵宾本人输入6位密码" />
            </el-form-item>
          </el-form>

          <el-button type="primary" style="width: 100%; height: 40px; font-weight: 600; letter-spacing: 1.5px" @click="submitScanBilling" :disabled="!cart.length">
            {{
              orderMode === 'POS_CONSUME' && payChannel === 'WECHAT'
                ? '发起微信扫码收款'
                : orderMode === 'POS_CONSUME' && payChannel === 'ALIPAY'
                  ? '发起支付宝扫码收款'
                  : '核验动态码并交割账单'
            }}
          </el-button>

          <!-- 等待会员手机二次验证实时状态 -->
          <div
            v-if="pendingVerifId"
            style="margin-top: 14px; padding: 12px 14px; border: 1px solid #c5a059; border-radius: 4px; background: #faf4e6"
          >
            <div style="font-family: var(--font-serif); font-weight: 600; color: #7a581b">
              [ 待授权 ] 已向贵宾手机端推送二次密码授权单 (#{{ pendingVerifId }})
            </div>
            <div style="font-size: 12px; color: var(--ink-secondary); margin-top: 4px">
              正等待贵宾本人在手机端输入6位独立支付密码，系统每 2 秒自动同步状态...
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 历史订单与退单冲正 -->
    <el-card shadow="never" style="margin-top: 18px">
      <template #header>
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-weight: 600; letter-spacing: 1px">消费结账台账（支持一键退单与一级引荐积分冲正）</span>
          <span style="font-size: 11px; color: var(--ink-secondary); font-family: var(--font-num)">TRANSACTION ARCHIVE</span>
        </div>
      </template>
      <el-table :data="orders" size="small" stripe>
        <el-table-column prop="order_no" label="单据编号" width="160" />
        <el-table-column prop="member_name" label="消费贵宾" width="100" />
        <el-table-column label="消费品项与去向" min-width="230">
          <template #default="{ row }">
            <div v-for="it in row.items" :key="it.id" style="margin: 2px 0">
              {{ it.product_name }} × {{ it.quantity }}
              <el-tag v-if="it.consume_mode === 'INTO_CUSTODY'" size="small" type="warning" style="margin-left: 4px">已转入私藏库</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="账单金额 / 积分抵扣" width="150">
          <template #default="{ row }">
            <span style="font-family: var(--font-num); font-weight: 600">¥{{ row.total_amount.toLocaleString() }}</span>
            <span v-if="row.points_deduct_amount > 0" style="color: var(--vermilion); font-size: 12px; margin-left: 4px">
              (抵¥{{ row.points_deduct_amount }})
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="pay_channel" label="结算方式" width="110" />
        <el-table-column label="状态" width="105">
          <template #default="{ row }">
            <el-tag :type="row.pay_status === 'PAID' ? 'success' : row.pay_status === 'REFUNDED' ? 'info' : 'danger'" size="small">
              {{ row.pay_status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="交割时间" width="155" />
        <el-table-column label="财务审计" width="110" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.pay_status !== 'REFUNDED'"
              type="danger"
              link
              size="small"
              @click="handleRefund(row)"
            >
              退单冲正
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 微信 / 支付宝扫码收款台弹窗 -->
    <el-dialog
      v-model="scanPayDialogVisible"
      :title="activeScanPay?.payChannel === 'WECHAT' ? '微信扫码收款台' : '支付宝扫码收款台'"
      width="440px"
      :close-on-click-modal="false"
      @close="handleScanPayDialogClose"
    >
      <div v-if="activeScanPay">
        <div style="text-align: center; padding: 10px 12px; background: #f8f4ec; border: 1px solid #dfd3bc; border-radius: 6px; margin-bottom: 14px">
          <div style="font-size: 12px; color: var(--ink-secondary)">
            {{ activeScanPay.memberName }} · {{ activeScanPay.subject }}
            <el-tag size="small" :type="activeScanPay.isLiveGateway ? 'success' : 'warning'" style="margin-left: 6px">
              {{ activeScanPay.isLiveGateway ? '实名商户网关' : (activeScanPay.usingStaticQr ? '门店收款码' : '模拟收银') }}
            </el-tag>
          </div>
          <div style="font-family: var(--font-num); font-size: 28px; font-weight: 700; color: #8c6928; margin: 4px 0">
            ¥{{ Number(activeScanPay.amount || 0).toLocaleString() }}
          </div>
          <div style="font-size: 11px; color: var(--ink-secondary)">支付单号：{{ activeScanPay.payOrderNo }}</div>
        </div>

        <el-tabs v-model="scanPayTab" stretch>
          <el-tab-pane label="出示收款码（主扫）" name="NATIVE_QR">
            <div style="display: flex; flex-direction: column; align-items: center; padding: 8px 0">
              <div style="padding: 12px; background: #fff; border: 1px solid #e6decb; border-radius: 8px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06)">
                <img :src="activeScanPay.qrDataUrl" alt="收款二维码" style="width: 210px; height: 210px; display: block; object-fit: contain" />
              </div>
              <div style="font-size: 12px; color: var(--ink-secondary); text-align: center; margin-top: 10px; line-height: 1.5">
                <template v-if="activeScanPay.isLiveGateway && !activeScanPay.confirmRequired">
                  请贵宾使用{{ activeScanPay.payChannel === 'WECHAT' ? '微信' : '支付宝' }}扫一扫完成支付，系统每 2 秒自动同步到账状态...
                </template>
                <template v-else-if="activeScanPay.usingStaticQr">
                  已展示门店预设收款码，请核实贵宾{{ activeScanPay.payChannel === 'WECHAT' ? '微信' : '支付宝' }}到账后点击下方确认入账
                </template>
                <template v-else>
                  当前处于模拟网关模式（未启用商户直连），可直接点击确认核销体验完整入账流程
                </template>
              </div>
              <el-button
                v-if="activeScanPay.confirmRequired"
                type="primary"
                style="width: 100%; margin-top: 12px; height: 38px; font-weight: 600"
                :loading="confirmingScanPay"
                @click="confirmDesktopScanPay"
              >
                已核实收款 · 确认核销入账
              </el-button>
            </div>
          </el-tab-pane>

          <el-tab-pane label="扫贵宾付款码（被扫）" name="AUTH_CODE">
            <div style="padding: 10px 0">
              <el-input
                v-model="authCodeInput"
                placeholder="请用案头扫码枪扫描或输入微信(10-15开头18位)/支付宝(25-30开头)付款码"
                clearable
                @keyup.enter="submitDesktopAuthCodePay"
              />
              <el-button
                type="primary"
                style="width: 100%; margin-top: 12px; height: 38px; font-weight: 600"
                :loading="confirmingScanPay"
                :disabled="!authCodeInput.trim()"
                @click="submitDesktopAuthCodePay"
              >
                发起{{ activeScanPay.payChannel === 'WECHAT' ? '微信' : '支付宝' }}扣款 (¥{{ Number(activeScanPay.amount || 0).toLocaleString() }})
              </el-button>
            </div>
          </el-tab-pane>
        </el-tabs>
      </div>
      <template #footer>
        <el-button @click="cancelDesktopScanPay">取消本次收款</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const products = ref<any[]>([]);
const categories = ref<any[]>([]);
const orders = ref<any[]>([]);
const pointsRule = ref<any>({ points_to_rmb_rate: 1, max_deduct_percent: 1, is_active: 1 });
const activeCat = ref('ALL');

const categoryNameMap = computed(() => {
  const m: Record<string, string> = {};
  for (const c of categories.value) m[c.code] = c.name;
  return m;
});
const cart = ref<any[]>([]);
const orderMode = ref<'POS_CONSUME' | 'POINTS_EXCHANGE'>('POS_CONSUME');
const payChannel = ref('BALANCE');
const pointsToUse = ref(0);
const dynamicToken = ref('');
const inspectedMember = ref<any>(null);
const selectedBookingId = ref<number | undefined>(undefined);
const previewCalc = ref<any>(null);
const verifyMode = ref<'MOBILE_POPUP' | 'POS_KEYPAD'>('MOBILE_POPUP');
const keypadPwd = ref('');

const pendingVerifId = ref<number | null>(null);
const scanPayDialogVisible = ref(false);
const activeScanPay = ref<any>(null);
const scanPayTab = ref<'NATIVE_QR' | 'AUTH_CODE'>('NATIVE_QR');
const authCodeInput = ref('');
const confirmingScanPay = ref(false);
let pollTimer: any = null;
let scanPayPollTimer: any = null;

const filteredProducts = computed(() => {
  if (activeCat.value === 'ALL') return products.value;
  return products.value.filter((p) => p.category === activeCat.value);
});

const totalAmount = computed(() =>
  cart.value.reduce((sum, item) => sum + item.price * item.quantity, 0)
);

const canPointsExchange = computed(
  () => cart.value.length > 0 && cart.value.every((item) => item.pointsPrice > 0)
);

const totalExchangePoints = computed(() =>
  cart.value.reduce((sum, item) => sum + (item.pointsPrice || 0) * item.quantity, 0)
);

function onOrderModeChange() {
  if (orderMode.value === 'POINTS_EXCHANGE') {
    pointsToUse.value = 0;
    selectedBookingId.value = undefined;
  }
  refreshPreview();
}

function addToCart(p: any) {
  const existing = cart.value.find((c) => c.productId === p.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.value.push({
      productId: p.id,
      name: p.name,
      price: p.price,
      pointsPrice: p.points_price || 0,
      quantity: 1,
      supportCustody: p.support_custody === 1,
      consumeMode: p.support_custody === 1 ? 'INTO_CUSTODY' : 'IN_STORE',
    });
  }
  if (orderMode.value === 'POINTS_EXCHANGE' && !canPointsExchange.value) {
    orderMode.value = 'POS_CONSUME';
  }
  refreshPreview();
}

async function inspectPosMember() {
  if (!dynamicToken.value.trim()) return;
  try {
    inspectedMember.value = await api.inspectMemberCode({ dynamicToken: dynamicToken.value.trim() });
    selectedBookingId.value = undefined;
    await refreshPreview();
  } catch (e: any) {
    inspectedMember.value = null;
    previewCalc.value = null;
    ElMessage.error(e.message);
  }
}

async function refreshPreview() {
  if (!inspectedMember.value?.memberId || !cart.value.length) {
    previewCalc.value = null;
    return;
  }
  try {
    previewCalc.value = await api.previewOrder({
      memberId: inspectedMember.value.memberId,
      bookingId: selectedBookingId.value,
      orderType: orderMode.value,
      payChannel: orderMode.value === 'POINTS_EXCHANGE' ? 'POINTS' : payChannel.value,
      pointsToUse: orderMode.value === 'POS_CONSUME' ? pointsToUse.value : 0,
      items: cart.value.map((c) => ({
        productId: c.productId,
        quantity: c.quantity,
        consumeMode: c.consumeMode,
      })),
    });
  } catch {
    previewCalc.value = null;
  }
}

async function loadAll() {
  const [prods, ords, rule, cats] = await Promise.all([
    api.getProducts(),
    api.getOrders(),
    api.getPointsRule('ALL'),
    api.getProductCategories().catch(() => []),
  ]);
  products.value = prods as any;
  orders.value = ords as any;
  pointsRule.value = rule || pointsRule.value;
  categories.value = (cats as any[]) || [];
}

async function submitScanBilling() {
  const isScanPay = orderMode.value === 'POS_CONSUME' && (payChannel.value === 'WECHAT' || payChannel.value === 'ALIPAY');
  if (!dynamicToken.value.trim() && !(isScanPay && inspectedMember.value?.memberId)) {
    ElMessage.warning('请先扫描或输入贵宾出示的 60 秒动态身份码 Token');
    return;
  }
  try {
    const orderPayload = {
      bookingId: orderMode.value === 'POS_CONSUME' ? selectedBookingId.value : undefined,
      orderType: orderMode.value,
      payChannel: orderMode.value === 'POINTS_EXCHANGE' ? 'POINTS' : payChannel.value,
      pointsToUse: orderMode.value === 'POS_CONSUME' ? pointsToUse.value : 0,
      items: cart.value.map((c) => ({
        productId: c.productId,
        quantity: c.quantity,
        consumeMode: c.consumeMode,
      })),
    };

    if (isScanPay) {
      let memberId = inspectedMember.value?.memberId;
      if (!memberId) {
        const info: any = await api.inspectMemberCode({ dynamicToken: dynamicToken.value.trim() });
        inspectedMember.value = info;
        memberId = info.memberId;
      }
      const res: any = await api.createPayOrder({
        memberId,
        payChannel: payChannel.value as 'WECHAT' | 'ALIPAY',
        payMode: 'NATIVE_QR',
        orderPayload,
      });
      if (res.status === 'PAID') {
        ElMessage.success(`结账成功！单号 ${res.order.order_no}`);
        resetPos();
        await loadAll();
      } else {
        activeScanPay.value = { ...res, orderPayload };
        scanPayTab.value = 'NATIVE_QR';
        authCodeInput.value = '';
        scanPayDialogVisible.value = true;
        startDesktopScanPayPolling(res.payOrderNo);
      }
      return;
    }

    const res: any = await api.scanAndBill({
      dynamicToken: dynamicToken.value.trim(),
      verifyMode: verifyMode.value,
      payPassword: keypadPwd.value,
      orderPayload,
    });

    if (res.status === 'PAID') {
      const bonusMsg = res.campaignReward?.bonusPoints ? `，满赠活动加赠 ${res.campaignReward.bonusPoints} 积分` : '';
      const depMsg = res.depositAppliedAmount > 0 ? `，已抵用预定金 ¥${res.depositAppliedAmount}` : '';
      ElMessage.success(
        `结账成功！单号 ${res.order.order_no}，一级引荐人获赠 ${res.pointsAwarded.level1Points} 积分${depMsg}${bonusMsg}`
      );
      resetPos();
      await loadAll();
    } else if (res.status === 'AWAITING_MEMBER_PASSWORD') {
      pendingVerifId.value = res.verificationId;
      startPolling(res.verificationId);
    }
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function stopDesktopScanPayPolling() {
  if (scanPayPollTimer) {
    clearInterval(scanPayPollTimer);
    scanPayPollTimer = null;
  }
}

function startDesktopScanPayPolling(payOrderNo: string) {
  stopDesktopScanPayPolling();
  scanPayPollTimer = setInterval(async () => {
    try {
      const st: any = await api.getPayOrderStatus(payOrderNo);
      if (st.status === 'PAID') {
        stopDesktopScanPayPolling();
        activeScanPay.value = null;
        scanPayDialogVisible.value = false;
        ElMessage.success(`扫码收款成功！订单 ${st.order?.order_no} 已入账`);
        resetPos();
        await loadAll();
      } else if (st.status === 'CANCELLED' || st.status === 'EXPIRED') {
        stopDesktopScanPayPolling();
        activeScanPay.value = null;
        scanPayDialogVisible.value = false;
        ElMessage.warning('扫码支付单已取消或超时');
      }
    } catch {
      // ignore transient error
    }
  }, 2000);
}

async function confirmDesktopScanPay() {
  if (!activeScanPay.value?.payOrderNo || confirmingScanPay.value) return;
  confirmingScanPay.value = true;
  try {
    const res: any = await api.confirmPayOrder(activeScanPay.value.payOrderNo);
    stopDesktopScanPayPolling();
    activeScanPay.value = null;
    scanPayDialogVisible.value = false;
    ElMessage.success(`核销入账成功！订单 ${res.order?.order_no}`);
    resetPos();
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    confirmingScanPay.value = false;
  }
}

async function submitDesktopAuthCodePay() {
  if (!activeScanPay.value || confirmingScanPay.value) return;
  const code = authCodeInput.value.trim();
  if (!code) {
    ElMessage.warning('请扫描或输入贵宾微信/支付宝付款码数字');
    return;
  }
  confirmingScanPay.value = true;
  try {
    const prevNo = activeScanPay.value.payOrderNo;
    const channel = activeScanPay.value.payChannel as 'WECHAT' | 'ALIPAY';
    const orderPayload = activeScanPay.value.orderPayload;
    const memberId = inspectedMember.value?.memberId;
    const res: any = await api.createPayOrder({
      memberId,
      payChannel: channel,
      payMode: 'AUTH_CODE',
      authCode: code,
      orderPayload,
    });
    if (prevNo && prevNo !== res.payOrderNo) {
      api.cancelPayOrder(prevNo).catch(() => {});
    }
    if (res.status === 'PAID') {
      stopDesktopScanPayPolling();
      activeScanPay.value = null;
      scanPayDialogVisible.value = false;
      ElMessage.success(`被扫收款成功！订单 ${res.order?.order_no}`);
      resetPos();
      await loadAll();
    } else {
      activeScanPay.value = { ...res, orderPayload };
      startDesktopScanPayPolling(res.payOrderNo);
      ElMessage.info('已发起扣款，正在同步支付结果...');
    }
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    confirmingScanPay.value = false;
  }
}

function handleScanPayDialogClose() {
  if (activeScanPay.value) {
    cancelDesktopScanPay();
  }
}

function cancelDesktopScanPay() {
  stopDesktopScanPayPolling();
  const payOrderNo = activeScanPay.value?.payOrderNo;
  activeScanPay.value = null;
  authCodeInput.value = '';
  scanPayDialogVisible.value = false;
  if (payOrderNo) {
    api.cancelPayOrder(payOrderNo).catch(() => {});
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
        ElMessage.success(`贵宾手机端支付密码核验通过！订单 ${st.order?.order_no} 结账完成`);
        resetPos();
        await loadAll();
      } else if (st.status === 'CANCELLED' || st.status === 'EXPIRED') {
        clearInterval(pollTimer);
        pendingVerifId.value = null;
        ElMessage.warning('贵宾已驳回或超时未确认付款');
      }
    } catch {
      clearInterval(pollTimer);
    }
  }, 2000);
}

function resetPos() {
  cart.value = [];
  orderMode.value = 'POS_CONSUME';
  dynamicToken.value = '';
  inspectedMember.value = null;
  selectedBookingId.value = undefined;
  previewCalc.value = null;
  keypadPwd.value = '';
  pointsToUse.value = 0;
}

async function handleRefund(row: any) {
  try {
    await ElMessageBox.confirm(`确认退单 ${row.order_no}？系统将自动冲正该单产生的自购与一级引荐人积分！`, '退单冲正确认', {
      type: 'warning',
    });
    const res: any = await api.refundOrder(row.id, { operatorName: '执事主管', reason: '案头退单冲正' });
    ElMessage.success(res.message);
    await loadAll();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

onMounted(loadAll);
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
  stopDesktopScanPayPolling();
});
</script>
