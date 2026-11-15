<template>
  <div>
    <el-row :gutter="18">
      <!-- 左侧：商品与服务点单区 -->
      <el-col :span="14">
        <el-card shadow="never" style="margin-bottom: 18px">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 600; letter-spacing: 1px">会所甄选名录（古树茶 · 佳酿 · 雪茄 · 私宴 · 棋牌）</span>
              <el-radio-group v-model="activeCat" size="small">
                <el-radio-button value="ALL">全部</el-radio-button>
                <el-radio-button value="TEA">古树茗茶</el-radio-button>
                <el-radio-button value="WINE">传世佳酿</el-radio-button>
                <el-radio-button value="CIGAR">古巴雪茄</el-radio-button>
                <el-radio-button value="DINING">定制私宴</el-radio-button>
                <el-radio-button value="MAHJONG">棋牌茗局</el-radio-button>
              </el-radio-group>
            </div>
          </template>

          <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px">
            <div
              v-for="p in filteredProducts"
              :key="p.id"
              style="border: 1px solid var(--border-stone); border-radius: 4px; padding: 10px 12px; cursor: pointer; background: #f9f6ef; transition: all 0.2s"
              @click="addToCart(p)"
            >
              <div style="display: flex; justify-content: space-between; align-items: center">
                <span style="font-size: 10px; letter-spacing: 1px; padding: 1px 5px; border: 1px solid #c5a059; color: #8c6928">
                  {{ p.category }}
                </span>
                <span style="font-size: 11px; color: var(--ink-secondary)">库藏 {{ p.stock_qty }} {{ p.unit }}</span>
              </div>
              <div style="font-family: var(--font-serif); font-weight: 600; margin-top: 6px; font-size: 13px; line-height: 1.3">{{ p.name }}</div>
              <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 2px">{{ p.vintage_or_origin }}</div>
              <div style="margin-top: 8px; display: flex; justify-content: space-between; align-items: center">
                <span style="font-family: var(--font-num); color: #8c6928; font-weight: 700; font-size: 15px">
                  ¥{{ p.price.toLocaleString() }}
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
              <span style="font-size: 12px; letter-spacing: 1.5px; color: #b7a990">账单应付总额</span>
              <span style="font-family: var(--font-num); color: var(--brass-soft); font-size: 20px; font-weight: 700">
                ¥ {{ totalAmount.toLocaleString() }}
              </span>
            </div>
          </div>

          <el-form label-width="105px" size="small">
            <el-form-item label="结算账户">
              <el-select v-model="payChannel" style="width: 100%">
                <el-option label="会员储值金扣款（须动态码+6位密码）" value="BALANCE" />
                <el-option label="董事白名单挂账（须动态码+6位密码）" value="CREDIT_TAB" />
                <el-option label="微信 / 支付宝当面付" value="WECHAT" />
              </el-select>
            </el-form-item>
            <el-form-item label="礼遇积分抵扣">
              <el-input-number v-model="pointsToUse" :min="0" :step="100" />
              <span style="margin-left: 8px; color: var(--ink-secondary)">（1 积分抵 ¥1）</span>
            </el-form-item>
            <el-form-item label="60秒动态令牌">
              <el-input
                v-model="dynamicToken"
                placeholder="请扫码或输入贵宾手机端出示的 MC:... 动态码"
                clearable
              />
            </el-form-item>
            <el-form-item label="二次核验方式">
              <el-radio-group v-model="verifyMode">
                <el-radio value="MOBILE_POPUP">推送贵宾手机端弹窗授权</el-radio>
                <el-radio value="POS_KEYPAD">案头密码键盘本人盲输</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item label="6位支付密码" v-if="verifyMode === 'POS_KEYPAD'">
              <el-input v-model="keypadPwd" type="password" maxlength="6" show-password placeholder="请由贵宾本人输入6位密码" />
            </el-form-item>
          </el-form>

          <el-button type="primary" style="width: 100%; height: 40px; font-weight: 600; letter-spacing: 1.5px" @click="submitScanBilling" :disabled="!cart.length">
            核验动态码并交割账单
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
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const products = ref<any[]>([]);
const orders = ref<any[]>([]);
const activeCat = ref('ALL');
const cart = ref<any[]>([]);
const payChannel = ref('BALANCE');
const pointsToUse = ref(0);
const dynamicToken = ref('');
const verifyMode = ref<'MOBILE_POPUP' | 'POS_KEYPAD'>('MOBILE_POPUP');
const keypadPwd = ref('');

const pendingVerifId = ref<number | null>(null);
let pollTimer: any = null;

const filteredProducts = computed(() => {
  if (activeCat.value === 'ALL') return products.value;
  return products.value.filter((p) => p.category === activeCat.value);
});

const totalAmount = computed(() =>
  cart.value.reduce((sum, item) => sum + item.price * item.quantity, 0)
);

function addToCart(p: any) {
  const existing = cart.value.find((c) => c.productId === p.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.value.push({
      productId: p.id,
      name: p.name,
      price: p.price,
      quantity: 1,
      supportCustody: p.support_custody === 1,
      consumeMode: p.support_custody === 1 ? 'INTO_CUSTODY' : 'IN_STORE',
    });
  }
}

async function loadAll() {
  const [prods, ords] = await Promise.all([api.getProducts(), api.getOrders()]);
  products.value = prods as any;
  orders.value = ords as any;
}

async function submitScanBilling() {
  if (!dynamicToken.value.trim()) {
    ElMessage.warning('请先扫描或输入贵宾出示的 60 秒动态身份码 Token');
    return;
  }
  try {
    const res: any = await api.scanAndBill({
      dynamicToken: dynamicToken.value.trim(),
      verifyMode: verifyMode.value,
      payPassword: keypadPwd.value,
      orderPayload: {
        orderType: 'POS_CONSUME',
        payChannel: payChannel.value,
        pointsToUse: pointsToUse.value,
        items: cart.value.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          consumeMode: c.consumeMode,
        })),
      },
    });

    if (res.status === 'PAID') {
      ElMessage.success(`结账成功！单号 ${res.order.order_no}，一级引荐人获赠 ${res.pointsAwarded.level1Points} 积分`);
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
  dynamicToken.value = '';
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
});
</script>
