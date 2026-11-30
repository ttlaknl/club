<template>
  <div>
    <!-- 未读预订与后厨忌口自动推送提醒条 -->
    <el-card
      v-if="unreadNotifications.length > 0"
      shadow="never"
      style="margin-bottom: 14px; border: 1px solid rgba(197, 160, 89, 0.45); background: #fffaf0"
    >
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
        <div style="display: flex; align-items: center; gap: 8px">
          <el-tag type="danger" size="small" effect="dark">即时推送</el-tag>
          <span style="font-weight: 600; font-size: 13px; color: #5c4314">
            当前有 {{ unreadNotifications.length }} 条新预订 / 后厨备餐 / 候补释放自动推送
          </span>
        </div>
        <div style="display: flex; gap: 8px">
          <el-button size="small" type="primary" plain @click="markAllRead">全部标为已读</el-button>
          <el-button size="small" @click="loadNotifications">刷新</el-button>
        </div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 6px; max-height: 140px; overflow-y: auto">
        <div
          v-for="item in unreadNotifications.slice(0, 5)"
          :key="item.id"
          style="
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            padding: 6px 10px;
            background: #ffffff;
            border-radius: 4px;
            border: 1px solid rgba(197, 160, 89, 0.25);
            font-size: 12px;
          "
        >
          <div style="flex: 1; min-width: 0">
            <strong style="color: #7a5d27; margin-right: 6px">{{ item.title }}</strong>
            <span style="color: #555">{{ item.content }}</span>
          </div>
          <el-button link type="primary" size="small" @click="markOneRead(item.id)">标为已读</el-button>
        </div>
      </div>
    </el-card>

    <!-- 顶部四维资产指标牌 -->
    <el-row :gutter="14" style="margin-bottom: 16px">
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card dark-gold">
          <div class="stat-label">STORED VALUE POOL · 会员储值资金池</div>
          <div class="stat-value">¥ {{ Number(summary.memberStats?.totalStoredValue || 0).toLocaleString() }}</div>
          <div style="margin-top: 6px; font-size: 11.5px; color: #b7a991">
            在册贵宾 {{ summary.memberStats?.totalMembers || 0 }} 位 · 挂账未结 ¥{{
              Number(summary.memberStats?.totalCreditUnpaid || 0).toLocaleString()
            }}
          </div>
        </div>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card">
          <div class="stat-label">CUMULATIVE REVENUE · 累计消费营收</div>
          <div class="stat-value">¥ {{ Number(summary.revenueStats?.grossSales || 0).toLocaleString() }}</div>
          <div style="margin-top: 6px; font-size: 11.5px; color: var(--ink-secondary)">
            累计结算 {{ summary.revenueStats?.totalOrders || 0 }} 席次
          </div>
        </div>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card">
          <div class="stat-label">HUMIDOR CLIMATE · 雪茄房恒温遥测</div>
          <div class="stat-value" style="color: #7a5d27">
            {{ summary.cigarHumidorSummary?.avgTemp || 18.5 }}°C / {{ summary.cigarHumidorSummary?.avgHumidity || 68 }}%
          </div>
          <div style="margin-top: 6px; font-size: 11.5px; color: var(--ink-secondary)">
            在柜寄养 {{ summary.cigarHumidorSummary?.totalSticks || 0 }} 支 · 醇化平稳
          </div>
        </div>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card">
          <div class="stat-label">CELLAR ALERTS · 30日内临期提醒</div>
          <div class="stat-value" :style="{ color: summary.expiringAlertsCount > 0 ? '#9e2a2b' : '#3b6e4c' }">
            {{ summary.expiringAlertsCount || 0 }} <span style="font-size: 13px; font-weight: 500">项</span>
          </div>
          <div style="margin-top: 6px; font-size: 11.5px; color: var(--ink-secondary)">
            近30日达适饮/保管期限之藏品
          </div>
        </div>
      </el-col>
    </el-row>

    <el-row :gutter="16">
      <!-- 左侧：后厨饮食禁忌高优先级警示笺 -->
      <el-col :span="12">
        <el-card shadow="never">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 700; font-size: 13.5px; letter-spacing: 0.8px">
                私房雅宴 · 近期饮食禁忌与备席手札
              </span>
              <span class="seal-pill">后厨必核</span>
            </div>
          </template>

          <div v-if="!summary.diningDietaryWarnings?.length" style="color: #999; padding: 28px 0; text-align: center">
            近期暂无待执行之私房宴席
          </div>

          <div v-for="item in summary.diningDietaryWarnings" :key="item.bookingNo" class="dietary-alert-box">
            <div class="dietary-alert-title">
              <span>
                {{ item.bookingDate }} · {{ item.timeSlot === 'LUNCH' ? '午席' : '晚席' }} · {{ item.memberName }}（{{ item.guestCount }}位）
              </span>
              <span style="font-family: var(--font-num); font-size: 12px; color: #7a6f5d">{{ item.bookingNo }}</span>
            </div>
            <div style="margin-top: 10px; display: flex; flex-wrap: wrap; gap: 6px">
              <span
                v-for="tag in item.dietaryTags"
                :key="tag"
                class="seal-pill"
                style="font-size: 11px; padding: 2px 9px"
              >
                忌：{{ tag }}
              </span>
              <el-tag v-if="!item.dietaryTags?.length" type="info" size="small">无特定标签</el-tag>
            </div>
            <div v-if="item.dietaryNotes" style="margin-top: 8px; font-size: 13px; color: #5c191a; font-weight: 600">
              主厨/侍酒师嘱咐：{{ item.dietaryNotes }}
            </div>
            <div v-if="item.prePrepareItems?.length" style="margin-top: 6px; font-size: 12px; color: #6e5528">
              提前调取私藏备席：{{ item.prePrepareItems.join(' 、 ') }}
            </div>
          </div>
        </el-card>
      </el-col>

      <!-- 右侧：董事长每日经营简报 & 包厢排期总览 -->
      <el-col :span="12">
        <el-card shadow="never" style="margin-bottom: 14px">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 700; font-size: 13.5px; letter-spacing: 0.8px">董事长每日内务简报（公众号晚间推送）</span>
              <el-button size="small" type="primary" plain @click="loadBriefing">刷新简报</el-button>
            </div>
          </template>
          <div
            style="
              background: #171410;
              color: #e4cc97;
              padding: 12px 15px;
              border-radius: 4px;
              border-left: 3px solid #c5a059;
              font-size: 12px;
              line-height: 1.65;
            "
          >
            <div style="font-family: var(--font-serif); font-weight: 600; margin-bottom: 5px; font-size: 13px">
              {{ briefing.title }}
            </div>
            <div style="color: #ded6c8">{{ briefing.textSummary }}</div>
          </div>
        </el-card>

        <el-card shadow="never">
          <template #header>
            <span style="font-weight: 700; font-size: 13.5px; letter-spacing: 0.8px">
              近期席位排期总览（壹桌私宴 + 贰桌棋牌联动）
            </span>
          </template>
          <el-table :data="summary.upcomingBookings" size="small" stripe>
            <el-table-column prop="booking_date" label="候席日期" width="105" />
            <el-table-column label="场次" width="75">
              <template #default="{ row }">
                {{ row.time_slot === 'LUNCH' ? '午席' : row.time_slot === 'DINNER' ? '晚席' : '全天' }}
              </template>
            </el-table-column>
            <el-table-column prop="venue_name" label="厅房" min-width="150" />
            <el-table-column prop="member_name" label="预订贵宾" width="95" />
            <el-table-column label="锁席类型" width="100">
              <template #default="{ row }">
                <span v-if="row.locks_dining" class="seal-pill" style="background: #8c6520">私宴+棋牌</span>
                <el-tag v-else size="small" type="info">茗战棋牌</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>

    <!-- 新增业务模块：待审核线上储值单 + 收银日结交接班对账 + 沉睡贵宾关怀预警 -->
    <el-row :gutter="16" style="margin-top: 16px">
      <el-col :span="12">
        <el-card shadow="never" style="margin-bottom: 14px">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 700; font-size: 13.5px">待审核线上储值单（防未付直接入账）</span>
              <el-tag size="small" :type="pendingRecharges.length > 0 ? 'warning' : 'info'">
                待核 {{ pendingRecharges.length }} 笔
              </el-tag>
            </div>
          </template>
          <div v-if="pendingRecharges.length === 0" style="color: #999; text-align: center; padding: 18px 0">
            暂无待核销线上储值申请
          </div>
          <el-table v-else :data="pendingRecharges" size="small" stripe>
            <el-table-column prop="request_no" label="申请单号" width="145" />
            <el-table-column prop="member_name" label="贵宾" width="90" />
            <el-table-column label="储值本金" width="100">
              <template #default="{ row }">¥{{ Number(row.principal_amount).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column prop="payment_channel" label="通道" width="80" />
            <el-table-column label="操作" min-width="145" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" link size="small" @click="handleConfirmRechargeReq(row)">
                  核实入账
                </el-button>
                <el-button type="danger" link size="small" @click="handleRejectRechargeReq(row)">
                  驳回
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-card shadow="never">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 700; font-size: 13.5px">沉睡高净值贵宾关怀预警（近30日无消费/预订）</span>
              <el-tag size="small" :type="careAlerts.dormantCount > 0 ? 'warning' : 'success'">
                {{ careAlerts.dormantCount || 0 }} 位待回访
              </el-tag>
            </div>
          </template>
          <div v-if="!careAlerts.dormantMembers?.length" style="color: #999; text-align: center; padding: 18px 0">
            暂无沉睡贵宾预警
          </div>
          <el-table v-else :data="careAlerts.dormantMembers" size="small" stripe>
            <el-table-column prop="name" label="贵宾" width="90" />
            <el-table-column prop="phoneObfuscated" label="馆内识别号" width="115" />
            <el-table-column label="储值结余" width="95">
              <template #default="{ row }">¥{{ Number(row.totalBalance).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column label="在柜酒茶/雪茄" width="110">
              <template #default="{ row }">{{ row.activeCustodyCount }}宗 / {{ row.activeCigarSticks }}支</template>
            </el-table-column>
            <el-table-column label="静默天数" width="85">
              <template #default="{ row }">{{ row.silentDays }} 天</template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>

      <el-col :span="12">
        <el-card shadow="never" style="margin-bottom: 14px">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 700; font-size: 13.5px">待核销线上购藏单（微信 / 支付宝实收确认）</span>
              <el-tag size="small" :type="pendingOnlineOrders.length > 0 ? 'warning' : 'info'">
                待核 {{ pendingOnlineOrders.length }} 笔
              </el-tag>
            </div>
          </template>
          <div v-if="pendingOnlineOrders.length === 0" style="color: #999; text-align: center; padding: 18px 0">
            暂无待核销线上购藏单
          </div>
          <el-table v-else :data="pendingOnlineOrders" size="small" stripe>
            <el-table-column prop="online_order_no" label="线上单号" width="145" />
            <el-table-column prop="member_name" label="贵宾" width="85" />
            <el-table-column label="购藏品项" min-width="140">
              <template #default="{ row }">
                {{ (row.items || []).map((i: any) => `${i.productName}×${i.quantity}`).join('、') }}
              </template>
            </el-table-column>
            <el-table-column label="实付" width="90">
              <template #default="{ row }">¥{{ Number(row.payable_amount).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column prop="pay_channel" label="通道" width="75" />
            <el-table-column label="操作" min-width="145" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" link size="small" @click="handleConfirmOnlineOrder(row)">
                  核实入库
                </el-button>
                <el-button type="danger" link size="small" @click="handleRejectOnlineOrder(row)">
                  驳回
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-card shadow="never">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <span style="font-weight: 700; font-size: 13.5px">收银日结交接班与业财对账</span>
              <el-button type="primary" size="small" @click="handleSubmitShiftSettlement">
                生成今日日结单
              </el-button>
            </div>
          </template>

          <el-descriptions :column="3" size="small" border style="margin-bottom: 12px">
            <el-descriptions-item label="统计日期">{{ shiftPreview.shiftDate || '-' }}</el-descriptions-item>
            <el-descriptions-item label="有效订单">{{ shiftPreview.orderCount || 0 }} 笔</el-descriptions-item>
            <el-descriptions-item label="退单数">{{ shiftPreview.refundCount || 0 }} 笔</el-descriptions-item>
            <el-descriptions-item label="今日营业额">
              ¥{{ Number(shiftPreview.grossSales || 0).toLocaleString() }}
            </el-descriptions-item>
            <el-descriptions-item label="储值抵扣">
              ¥{{ Number(shiftPreview.balancePaidTotal || 0).toLocaleString() }}
            </el-descriptions-item>
            <el-descriptions-item label="现金/外部实收">
              ¥{{ Number(shiftPreview.cashPaidTotal || 0).toLocaleString() }}
            </el-descriptions-item>
            <el-descriptions-item label="签单挂账">
              ¥{{ Number(shiftPreview.creditTabTotal || 0).toLocaleString() }}
            </el-descriptions-item>
            <el-descriptions-item label="当日新增储值">
              ¥{{ Number(shiftPreview.rechargePrincipalTotal || 0).toLocaleString() }}
            </el-descriptions-item>
            <el-descriptions-item label="退单总额">
              ¥{{ Number(shiftPreview.refundAmount || 0).toLocaleString() }}
            </el-descriptions-item>
          </el-descriptions>

          <el-table :data="shiftSettlements.slice(0, 6)" size="small" stripe>
            <el-table-column prop="settlement_no" label="日结单号" width="145" />
            <el-table-column prop="shift_date" label="日期" width="95" />
            <el-table-column label="营业额" width="95">
              <template #default="{ row }">¥{{ Number(row.gross_sales).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column label="新增储值" width="95">
              <template #default="{ row }">¥{{ Number(row.recharge_principal_total).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column prop="operator_name" label="确认人" min-width="90" />
          </el-table>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const summary = ref<any>({});
const briefing = ref<any>({});
const unreadNotifications = ref<any[]>([]);
const pendingRecharges = ref<any[]>([]);
const pendingOnlineOrders = ref<any[]>([]);
const shiftPreview = ref<any>({});
const shiftSettlements = ref<any[]>([]);
const careAlerts = ref<any>({ dormantCount: 0, dormantMembers: [] });

async function loadNotifications() {
  const res: any = await api.getBookingNotifications();
  const list: any[] = Array.isArray(res) ? res : (res?.items || []);
  unreadNotifications.value = list.filter((item) => !item.is_read);
}

async function markOneRead(id: number) {
  await api.markNotificationRead(id);
  await loadNotifications();
}

async function markAllRead() {
  await api.markAllNotificationsRead();
  ElMessage.success('已全部标为已读');
  await loadNotifications();
}

async function loadOperationalPanels() {
  const [rr, oo, sp, ss, ca] = await Promise.all([
    api.getRechargeRequests('PENDING').catch(() => []),
    api.getOnlineOrders('PENDING').catch(() => []),
    api.getShiftSettlementPreview().catch(() => ({})),
    api.getShiftSettlements().catch(() => []),
    api.getCareAlerts(30).catch(() => ({ dormantCount: 0, dormantMembers: [] })),
  ]);
  pendingRecharges.value = rr as any[];
  pendingOnlineOrders.value = oo as any[];
  shiftPreview.value = sp;
  shiftSettlements.value = ss as any[];
  careAlerts.value = ca;
}

async function handleConfirmRechargeReq(row: any) {
  try {
    await ElMessageBox.confirm(
      `确认已收到「${row.member_name}」通过 ${row.payment_channel} 汇入的 ¥${Number(
        row.principal_amount
      ).toLocaleString()}，并立即充入其会籍账户？`,
      '核实储值入账'
    );
    await api.confirmRechargeRequest(row.id);
    ElMessage.success(`储值单 ${row.request_no} 已核实入账`);
    await loadData();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

async function handleRejectRechargeReq(row: any) {
  try {
    await ElMessageBox.confirm(`确认驳回储值申请单 ${row.request_no}？`, '驳回确认');
    await api.rejectRechargeRequest(row.id, { reason: '未收到对应款项，财务已驳回' });
    ElMessage.info('已驳回该线上储值申请');
    await loadOperationalPanels();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

async function handleConfirmOnlineOrder(row: any) {
  try {
    await ElMessageBox.confirm(
      `确认已收到「${row.member_name}」通过 ${row.pay_channel} 支付的 ¥${Number(
        row.payable_amount
      ).toLocaleString()}，并立即核减库存、记账入窖？`,
      '核实线上购藏收款'
    );
    await api.confirmOnlineOrder(row.id);
    ElMessage.success(`线上购藏单 ${row.online_order_no} 已核实入账`);
    await loadData();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

async function handleRejectOnlineOrder(row: any) {
  try {
    await ElMessageBox.confirm(`确认驳回线上购藏单 ${row.online_order_no}？`, '驳回确认');
    await api.rejectOnlineOrder(row.id, { reason: '未确认到对应收款，财务已驳回' });
    ElMessage.info('已驳回该线上购藏单');
    await loadOperationalPanels();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

async function handleSubmitShiftSettlement() {
  try {
    const res: any = await api.createShiftSettlement({});
    ElMessage.success(`已生成交接班日结单 ${res.settlement_no}`);
    await loadOperationalPanels();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function loadData() {
  summary.value = await api.getDashboard();
  await Promise.all([loadBriefing(), loadNotifications(), loadOperationalPanels()]);
}

async function loadBriefing() {
  briefing.value = await api.getBossBriefing();
}

onMounted(loadData);
</script>
