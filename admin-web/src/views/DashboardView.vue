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
      <el-col :span="6">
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
      <el-col :span="6">
        <div class="stat-card">
          <div class="stat-label">CUMULATIVE REVENUE · 累计消费营收</div>
          <div class="stat-value">¥ {{ Number(summary.revenueStats?.grossSales || 0).toLocaleString() }}</div>
          <div style="margin-top: 6px; font-size: 11.5px; color: var(--ink-secondary)">
            累计结算 {{ summary.revenueStats?.totalOrders || 0 }} 席次
          </div>
        </div>
      </el-col>
      <el-col :span="6">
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
      <el-col :span="6">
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
                澜庭私宴（壹号厅）· 近期饮食禁忌与备席手札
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
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

const summary = ref<any>({});
const briefing = ref<any>({});
const unreadNotifications = ref<any[]>([]);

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

async function loadData() {
  summary.value = await api.getDashboard();
  await Promise.all([loadBriefing(), loadNotifications()]);
}

async function loadBriefing() {
  briefing.value = await api.getBossBriefing();
}

onMounted(loadData);
</script>
