<template>
  <div>
    <!-- 日期筛选与实时排期矩阵 -->
    <el-card shadow="never" style="margin-bottom: 18px">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
        <div style="display: flex; align-items: center; gap: 14px">
          <span style="font-family: var(--font-serif); font-weight: 600; letter-spacing: 1px">席位排期检索</span>
          <el-date-picker
            v-model="selectedDate"
            type="date"
            value-format="YYYY-MM-DD"
            :clearable="false"
            @change="loadAvailability"
          />
          <span style="font-size: 12px; color: var(--ink-secondary); letter-spacing: 0.5px">
            会所席位编制：壹号「澜庭」私宴兼棋牌厅（1桌私宴 · 含1桌棋牌） / 贰号「竹韵」独立茗茶棋牌阁（1桌棋牌）
          </span>
        </div>
        <el-button type="primary" @click="openNewBookingModal">执事代客锁席</el-button>
      </div>

      <!-- 实时两厅午晚市状态卡片 -->
      <el-row :gutter="16" style="margin-top: 18px" v-if="availability.slots">
        <el-col :span="12" v-for="slotKey in ['LUNCH', 'DINNER']" :key="slotKey">
          <div style="border: 1px solid var(--border-stone); border-radius: 4px; padding: 16px; background: #f8f4ec">
            <div style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center">
              <div>
                <span style="font-family: var(--font-serif); font-weight: 600; font-size: 15px; letter-spacing: 1px">
                  {{ slotKey === 'LUNCH' ? '午席 · 日间茗局' : '晚席 · 秉烛夜宴' }}
                </span>
                <span style="font-family: var(--font-num); font-size: 12px; color: var(--ink-secondary); margin-left: 8px">
                  {{ slotKey === 'LUNCH' ? '11:30 - 16:30' : '17:30 - 23:00' }}
                </span>
              </div>
              <el-tag size="small" :type="availability.slots[slotKey].availableMahjongCount > 0 ? 'success' : 'danger'">
                余棋牌席：{{ availability.slots[slotKey].availableMahjongCount }} / 2 桌
              </el-tag>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">
              <div
                style="padding: 12px; border-radius: 4px; border: 1px solid"
                :style="{
                  background: availability.slots[slotKey].room1Available ? '#fbf9f4' : '#fdf5f4',
                  borderColor: availability.slots[slotKey].room1Available ? '#d8d0c0' : '#d9a7a4'
                }"
              >
                <div style="font-family: var(--font-serif); font-weight: 600; font-size: 13px">壹号 · 澜庭私宴棋牌厅</div>
                <div v-if="availability.slots[slotKey].room1Available" style="color: #4f7842; font-size: 12px; margin-top: 6px">
                  [ 空置 ] 可预约私宴或单订棋牌
                </div>
                <div v-else style="color: var(--vermilion); font-size: 12px; margin-top: 6px">
                  [ 已锁 ] {{ availability.slots[slotKey].room1Booking.member_name }} ·
                  {{ availability.slots[slotKey].room1Booking.locks_dining ? '私宴含棋牌整厅包席' : '单订壹号棋牌席' }}
                </div>
              </div>
              <div
                style="padding: 12px; border-radius: 4px; border: 1px solid"
                :style="{
                  background: availability.slots[slotKey].room2Available ? '#fbf9f4' : '#fdf5f4',
                  borderColor: availability.slots[slotKey].room2Available ? '#d8d0c0' : '#d9a7a4'
                }"
              >
                <div style="font-family: var(--font-serif); font-weight: 600; font-size: 13px">贰号 · 竹韵独立棋牌阁</div>
                <div v-if="availability.slots[slotKey].room2Available" style="color: #4f7842; font-size: 12px; margin-top: 6px">
                  [ 空置 ] 可单订静谧棋牌
                </div>
                <div v-else style="color: var(--vermilion); font-size: 12px; margin-top: 6px">
                  [ 已锁 ] {{ availability.slots[slotKey].room2Booking.member_name }} · 茗茶手谈中
                </div>
              </div>
            </div>
          </div>
        </el-col>
      </el-row>
    </el-card>

    <!-- 预订记录与后厨饮食禁忌明细表 -->
    <el-card shadow="never" style="margin-bottom: 18px">
      <template #header>
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-weight: 600; letter-spacing: 1px">席位预约台账与后厨忌口呈批单</span>
          <span style="font-size: 11px; color: var(--ink-secondary); font-family: var(--font-num)">RESERVATION &amp; DIETARY LEDGER</span>
        </div>
      </template>
      <el-table :data="bookings" stripe size="small">
        <el-table-column prop="booking_no" label="预约单号" width="150" />
        <el-table-column prop="booking_date" label="入席日期" width="105" />
        <el-table-column label="场次" width="75">
          <template #default="{ row }">{{ row.time_slot === 'LUNCH' ? '午席' : row.time_slot === 'DINNER' ? '晚席' : '全天' }}</template>
        </el-table-column>
        <el-table-column prop="venue_name" label="厅房空间" min-width="170" />
        <el-table-column label="主宾" width="160">
          <template #default="{ row }">
            <div style="font-weight: 600">{{ row.member_name }}</div>
            <div style="font-family: var(--font-num); font-size: 12px; color: var(--ink-secondary)">{{ row.phone_obfuscated }}</div>
          </template>
        </el-table-column>
        <el-table-column label="饮食忌口与侍酒师备席" min-width="260">
          <template #default="{ row }">
            <div v-if="row.dietaryTags?.length" style="display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px">
              <span v-for="t in row.dietaryTags" :key="t" class="seal-pill">{{ t }}</span>
            </div>
            <div v-if="row.dietary_notes" style="font-size: 12px; color: var(--vermilion)">{{ row.dietary_notes }}</div>
            <span v-if="!row.dietaryTags?.length && !row.dietary_notes" style="color: #999">常规备席</span>
          </template>
        </el-table-column>
        <el-table-column label="预约礼金" width="115">
          <template #default="{ row }">
            <span v-if="row.deposit_amount > 0" style="font-family: var(--font-num); font-weight: 600">
              ¥{{ row.deposit_amount }} ({{ row.deposit_status }})
            </span>
            <span v-else style="color: #999">-</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 'CANCELLED' ? 'info' : row.status === 'COMPLETED' ? 'success' : 'warning'" size="small">
              {{ row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="执事操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 'CONFIRMED'"
              type="danger"
              link
              size="small"
              @click="handleCancel(row)"
            >
              撤席 / 退定
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 餐饮满座候补排队列表 -->
    <el-card shadow="never">
      <template #header>
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-weight: 600; letter-spacing: 1px">壹号私宴厅 · 满席候补名册</span>
          <span style="font-size: 11px; color: var(--ink-secondary); font-family: var(--font-num)">WAITLIST ARCHIVE</span>
        </div>
      </template>
      <el-table :data="waitlists" size="small" empty-text="当前尚无候补登记贵宾">
        <el-table-column prop="target_date" label="期望日期" width="110" />
        <el-table-column prop="time_slot" label="时段" width="90" />
        <el-table-column prop="member_name" label="贵宾姓名" width="110" />
        <el-table-column prop="phone_obfuscated" label="联系电话" width="130" />
        <el-table-column prop="guest_count" label="人数" width="70" />
        <el-table-column prop="dietary_notes" label="饮食忌口备注" />
        <el-table-column prop="status" label="状态" width="100" />
      </el-table>
    </el-card>

    <!-- 预订自动推送与短信发送回执 -->
    <el-card shadow="never" style="margin-top: 16px">
      <template #header>
        <div style="display: flex; justify-content: space-between; align-items: center">
          <div style="display: flex; align-items: center; gap: 10px">
            <span style="font-weight: 600; letter-spacing: 1px">预订自动推送与短信发送回执</span>
            <el-tag v-if="unreadNotificationCount > 0" type="danger" size="small" effect="dark">
              {{ unreadNotificationCount }} 条未读推送
            </el-tag>
          </div>
          <div style="display: flex; align-items: center; gap: 8px">
            <el-button
              v-if="unreadNotificationCount > 0"
              size="small"
              type="primary"
              plain
              @click="handleMarkAllRead"
            >
              全部标为已读
            </el-button>
            <el-button size="small" @click="loadAll">刷新回执</el-button>
          </div>
        </div>
      </template>

      <el-tabs v-model="activePushTab">
        <el-tab-pane :label="`系统自动推送 (${notifications.length})`" name="notifications">
          <el-table :data="notifications" size="small" max-height="280" empty-text="暂无自动推送记录">
            <el-table-column label="状态" width="80">
              <template #default="{ row }">
                <el-tag :type="row.is_read ? 'info' : 'danger'" size="small">
                  {{ row.is_read ? '已读' : '未读' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="category" label="触发事件" width="165">
              <template #default="{ row }">
                <el-tag size="small" effect="plain">{{ row.category }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="target_role" label="接收端" width="90" />
            <el-table-column prop="title" label="推送标题" min-width="180" />
            <el-table-column prop="content" label="推送内容" min-width="260" show-overflow-tooltip />
            <el-table-column prop="created_at" label="推送时间" width="165" />
            <el-table-column label="操作" width="95" align="right">
              <template #default="{ row }">
                <el-button
                  v-if="!row.is_read"
                  link
                  type="primary"
                  size="small"
                  @click="handleMarkRead(row.id)"
                >
                  标为已读
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane :label="`短信网关审计日志 (${smsLogs.length})`" name="sms">
          <el-table :data="smsLogs" size="small" max-height="280" empty-text="暂无短信发送日志">
            <el-table-column prop="scene_label" label="业务场景" width="140" />
            <el-table-column prop="masked_target" label="脱敏手机号" width="130">
              <template #default="{ row }">
                <span style="font-family: var(--font-num)">{{ row.masked_target }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="provider_mode" label="通道模式" width="120">
              <template #default="{ row }">
                <el-tag :type="row.provider_mode === 'SIMULATED' ? 'warning' : 'success'" size="small">
                  {{ row.provider_mode }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="90" />
            <el-table-column prop="summary" label="报文摘要" min-width="260" show-overflow-tooltip />
            <el-table-column prop="created_at" label="发送时间" width="165" />
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </el-card>

    <!-- 新建预订弹窗 -->
    <el-dialog v-model="dialogVisible" title="执事代客锁席（含私宴T-1校验与饮食忌口）" width="560px">
      <el-form label-width="115px">
        <el-form-item label="预约贵宾">
          <el-select v-model="form.memberId" filterable style="width: 100%" @change="onMemberChange">
            <el-option v-for="m in members" :key="m.id" :label="`${m.name} (${m.phoneObfuscated})`" :value="m.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="席位规制">
          <el-radio-group v-model="form.serviceType">
            <el-radio-button value="DINING_WITH_MAHJONG">壹号私宴兼棋牌厅</el-radio-button>
            <el-radio-button value="MAHJONG_ONLY">独立棋牌茗茶</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="入席日期">
          <el-date-picker v-model="form.bookingDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="场次时段">
          <el-radio-group v-model="form.timeSlot">
            <el-radio-button value="LUNCH">午席</el-radio-button>
            <el-radio-button value="DINNER">晚席</el-radio-button>
            <el-radio-button value="FULL_DAY">全天包席</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="宾客人数">
          <el-input-number v-model="form.guestCount" :min="1" :max="16" />
        </el-form-item>
        <el-form-item label="饮食忌口标签" v-if="form.serviceType !== 'MAHJONG_ONLY'">
          <el-checkbox-group v-model="form.dietaryTags">
            <el-checkbox v-for="tag in presetDietaryTags" :key="tag" :label="tag" :value="tag" />
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="侍餐与忌口嘱托">
          <el-input v-model="form.dietaryNotes" type="textarea" :rows="2" placeholder="如：主宾痛风忌海鲜浓汤，提前醒拉菲" />
        </el-form-item>
        <el-form-item label="冻结食材定金" v-if="form.serviceType !== 'MAHJONG_ONLY'">
          <el-switch v-model="form.freezeDeposit" active-text="冻结 ¥1,000 鲜活食材定金" />
        </el-form-item>
        <el-form-item label="执事长特批" v-if="form.serviceType !== 'MAHJONG_ONLY'">
          <el-switch v-model="form.isButlerOverride" active-text="特批豁免「私宴提前1天」限制" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitBooking">确认锁席</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

function formatLocalDate(dt = new Date()): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const tomorrow = formatLocalDate(new Date(Date.now() + 86400000));
const selectedDate = ref(tomorrow);
const availability = ref<any>({});
const bookings = ref<any[]>([]);
const waitlists = ref<any[]>([]);
const members = ref<any[]>([]);
const notifications = ref<any[]>([]);
const smsLogs = ref<any[]>([]);
const activePushTab = ref('notifications');
const unreadNotificationCount = computed(
  () => notifications.value.filter((item) => !item.is_read).length,
);

const presetDietaryTags = [
  '海鲜过敏', '坚果过敏', '不吃牛肉', '不吃羊肉', '不吃香菜', '免葱姜蒜', '免辣', '少盐少油', '清真', '全素',
];

const dialogVisible = ref(false);
const form = ref({
  memberId: undefined as number | undefined,
  serviceType: 'DINING_WITH_MAHJONG',
  bookingDate: tomorrow,
  timeSlot: 'DINNER',
  guestCount: 8,
  dietaryTags: [] as string[],
  dietaryNotes: '',
  freezeDeposit: true,
  depositAmount: 1000,
  isButlerOverride: false,
});

async function loadAvailability() {
  availability.value = await api.getAvailability(selectedDate.value);
}

async function loadAll() {
  const [av, bks, wl, mems, notifs, logs] = await Promise.all([
    api.getAvailability(selectedDate.value),
    api.getBookings(),
    api.getWaitlists(),
    api.getMembers(),
    api.getBookingNotifications(),
    api.getSmsLogs(),
  ]);
  availability.value = av;
  bookings.value = bks as any;
  waitlists.value = wl as any;
  members.value = mems as any;
  notifications.value = Array.isArray(notifs) ? notifs : ((notifs as any)?.items || []);
  smsLogs.value = logs as any;
}

async function handleMarkRead(id: number) {
  await api.markNotificationRead(id);
  await loadAll();
}

async function handleMarkAllRead() {
  await api.markAllNotificationsRead();
  ElMessage.success('已全部标为已读');
  await loadAll();
}

function openNewBookingModal() {
  if (!form.value.memberId && members.value.length > 0) {
    form.value.memberId = members.value[0].id;
  }
  if (form.value.memberId) {
    onMemberChange(form.value.memberId);
  }
  dialogVisible.value = true;
}

function onMemberChange(memberId: number) {
  const m = members.value.find((item) => item.id === memberId);
  if (m?.dietaryPreferences) {
    form.value.dietaryTags = [...(m.dietaryPreferences.tags || [])];
    form.value.dietaryNotes = m.dietaryPreferences.notes || '';
  }
}

async function submitBooking() {
  try {
    await api.createBooking(form.value);
    ElMessage.success('厅房锁席成功，已通过内存脱敏网关派发预约确认短信');
    dialogVisible.value = false;
    selectedDate.value = form.value.bookingDate;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleCancel(row: any) {
  try {
    await ElMessageBox.confirm(`确认撤除席位预约 ${row.booking_no}？`, '撤席确认');
    const res: any = await api.cancelBooking(row.id, true);
    ElMessage.success(res.message);
    await loadAll();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

onMounted(loadAll);
</script>
