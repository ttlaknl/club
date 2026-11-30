<template>
  <div>
    <!-- 自动候补释放与预订消息提示横幅 -->
    <div
      v-if="activeWaitlistNotice || unreadMemberNotices.length > 0"
      class="lacquer-card"
      style="border-color: rgba(197, 160, 89, 0.55); background: rgba(197, 160, 89, 0.1)"
    >
      <div v-if="activeWaitlistNotice" style="display: flex; justify-content: space-between; align-items: center; gap: 10px">
        <div style="font-size: 12px; color: #f5dfb0">
          <strong>席位空出提醒：</strong>
          {{ activeWaitlistNotice.target_date }} {{ activeWaitlistNotice.time_slot === 'LUNCH' ? '午席' : '晚席' }} 已可预订，请尽快锁定！
        </div>
        <button class="btn-brass" style="padding: 5px 10px; font-size: 11px; white-space: nowrap" @click="jumpToWaitlistSlot(activeWaitlistNotice)">
          立即前往锁席
        </button>
      </div>
      <div
        v-for="n in unreadMemberNotices.slice(0, 2)"
        :key="n.id"
        style="font-size: 11px; color: #d8c7a3; margin-top: 6px; line-height: 1.5"
      >
        • {{ n.title }}：{{ n.content }}
      </div>
    </div>

    <div class="booking-layout">
      <div class="booking-main">
        <!-- 顶部业态切换：私宴包厢 vs 独立棋牌室 -->
        <div class="segmented-bar" style="grid-template-columns: 1fr 1fr">
          <div
            class="segment-item"
            :class="{ active: serviceType === 'DINING_WITH_MAHJONG' }"
            @click="onSelectService('DINING_WITH_MAHJONG')"
          >
            私宴包厢 · 餐饮雅席
          </div>
          <div
            class="segment-item"
            :class="{ active: serviceType === 'MAHJONG_ONLY' }"
            @click="onSelectService('MAHJONG_ONLY')"
          >
            独立棋牌 · 茗茶手谈
          </div>
        </div>

    <!-- 横向7日宣纸日历选择条 -->
    <div class="lacquer-card">
      <div class="section-header">
        <span class="section-title-cn">择日候席</span>
        <span style="font-size: 11px; color: var(--brass)">
          {{
            serviceType === 'DINING_WITH_MAHJONG'
              ? `私宴包厢共设 ${currentSlotInfo?.totalDiningCount ?? 1} 间 · 须提前预订备菜`
              : `全会所共设 ${currentSlotInfo?.totalMahjongCount ?? 2} 席棋牌 · 实时锁席`
          }}
        </span>
      </div>

      <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 12px">
        <div
          v-for="d in quickDates"
          :key="d.dateStr"
          @click="!d.disabled && selectQuickDate(d.dateStr)"
          style="
            padding: 9px 4px;
            text-align: center;
            border-radius: 6px;
            border: 1px solid;
            transition: all 0.15s;
          "
          :style="{
            cursor: d.disabled ? 'not-allowed' : 'pointer',
            opacity: d.disabled ? 0.35 : 1,
            borderColor: bookingDate === d.dateStr ? 'var(--brass)' : 'rgba(197,160,89,0.16)',
            background: bookingDate === d.dateStr ? 'rgba(197,160,89,0.16)' : '#12100d',
          }"
        >
          <div style="font-size: 10px; color: var(--ink-secondary)">{{ d.label }}</div>
          <div style="font-family: var(--font-num); font-size: 14px; font-weight: 600; color: var(--ink-light); margin-top: 2px">
            {{ d.shortDate }}
          </div>
        </div>
      </div>

      <!-- 更多远期日期 -->
      <div style="display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--ink-secondary)">
        <span>当前选定日期：{{ bookingDate }}</span>
        <input
          type="date"
          v-model="bookingDate"
          :min="minDate"
          class="field-input"
          style="width: 145px; padding: 5px 8px; font-size: 12px"
          @change="loadAvail"
        />
      </div>
    </div>

    <!-- 午席 / 晚席 空间排期实况 -->
    <div class="lacquer-card" v-if="avail.slots">
      <div class="section-header">
        <span class="section-title-cn">席位时段与房态</span>
        <span class="section-sub-en">AVAILABILITY</span>
      </div>

      <div class="slot-grid">
        <div
          v-for="slotKey in (['LUNCH', 'DINNER'] as const)"
          :key="slotKey"
          @click="timeSlot = slotKey"
          style="padding: 14px 12px; border-radius: 8px; cursor: pointer; border: 1px solid; transition: all 0.2s"
          :style="{
            borderColor: timeSlot === slotKey ? 'var(--brass)' : 'rgba(197,160,89,0.15)',
            background: timeSlot === slotKey ? 'rgba(197,160,89,0.12)' : '#12100d',
          }"
        >
          <div style="display: flex; justify-content: space-between; align-items: center">
            <span style="font-family: var(--font-serif); font-size: 15px; font-weight: 600">
              {{ slotKey === 'LUNCH' ? '午席雅叙' : '晚席私宴' }}
            </span>
            <span style="font-family: var(--font-num); font-size: 11px; color: var(--ink-secondary)">
              {{ slotKey === 'LUNCH' ? '11:00–16:30' : '17:00–23:00' }}
            </span>
          </div>

          <div style="margin-top: 10px; font-size: 11px">
            <template v-if="serviceType === 'DINING_WITH_MAHJONG'">
              <span v-if="avail.slots[slotKey].diningAvailable" style="color: #7ab88f">
                ● 余 {{ avail.slots[slotKey].availableDiningCount }} 间私宴包厢可约
              </span>
              <span v-else style="color: #d96b5c">
                ● {{ avail.slots[slotKey].diningOccupiedReason }}
              </span>
            </template>
            <template v-else>
              <span v-if="avail.slots[slotKey].availableMahjongCount > 0" style="color: #7ab88f">
                ● 尚余 {{ avail.slots[slotKey].availableMahjongCount }} 席棋牌可约
              </span>
              <span v-else style="color: #d96b5c">● 本时段棋牌包厢均已满席</span>
            </template>
          </div>
        </div>
      </div>

      <!-- 动态包厢清单可选（实时同步后台房间配置） -->
      <div v-if="eligibleSlotRooms.length > 0" style="margin-top: 14px">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px">
          <span class="field-label" style="margin-bottom: 0">选定房间 / 包厢</span>
          <span style="font-size: 10.5px; color: var(--ink-secondary)">未指定将智能分配空房</span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px">
          <span
            class="tag-pill"
            :class="{ 'active-brass': selectedVenueId === undefined }"
            @click="selectedVenueId = undefined"
          >
            智能优先分配
          </span>
          <span
            v-for="rm in eligibleSlotRooms"
            :key="rm.venueId"
            class="tag-pill"
            :class="{ 'active-brass': selectedVenueId === rm.venueId }"
            :style="{
              opacity: rm.available ? 1 : 0.4,
              cursor: rm.available ? 'pointer' : 'not-allowed',
            }"
            @click="rm.available && (selectedVenueId = rm.venueId)"
          >
            {{ rm.name }}({{ rm.maxGuests }}位) · {{ rm.available ? '可约' : '已锁' }}
          </span>
        </div>
      </div>

      <!-- 贵宾人数 -->
      <div style="margin-top: 16px; display: flex; justify-content: space-between; align-items: center">
        <span class="field-label" style="margin-bottom: 0">到店贵宾人数</span>
        <div style="display: flex; align-items: center; gap: 10px">
          <button class="btn-ghost" style="padding: 4px 10px" @click="guestCount = Math.max(1, guestCount - 1)">-</button>
          <span style="font-family: var(--font-num); font-size: 16px; font-weight: 600; min-width: 36px; text-align: center">
            {{ guestCount }} 位
          </span>
          <button class="btn-ghost" style="padding: 4px 10px" @click="guestCount = Math.min(maxGuestLimit, guestCount + 1)">+</button>
        </div>
      </div>
    </div>

    <!-- 餐饮专属：饮食禁忌与过敏原档案 -->
    <div class="lacquer-card" v-if="serviceType === 'DINING_WITH_MAHJONG'" style="border-color: rgba(166, 52, 41, 0.4)">
      <div class="section-header" style="border-bottom-color: rgba(166, 52, 41, 0.2)">
        <div>
          <span class="section-title-cn" style="color: #f0d8d5">饮食禁忌与主厨定制嘱咐</span>
        </div>
        <span class="seal-badge">后厨必遵</span>
      </div>

      <div style="margin-bottom: 10px">
        <span
          v-for="tag in dietaryOptions"
          :key="tag"
          class="tag-pill"
          :class="{ 'active-vermilion': dietaryTags.includes(tag) }"
          @click="toggleDietaryTag(tag)"
        >
          {{ tag }}
        </span>
      </div>

      <textarea
        v-model="dietaryNotes"
        rows="2"
        class="field-input"
        placeholder="请示主宾及随行贵客之特殊忌口（例：痛风忌海鲜浓汤、严禁花生制品、汤品偏清淡）"
      />
    </div>

    <!-- 侍酒师/茶艺师提前备席 -->
    <div class="lacquer-card" v-if="selectableAssets.length">
      <div class="section-header">
        <span class="section-title-cn">调取私藏 · 提前醒酒备茶</span>
        <span class="section-sub-en">SOMMELIER PREP</span>
      </div>
      <div>
        <span
          v-for="a in selectableAssets"
          :key="a"
          class="tag-pill"
          :class="{ 'active-brass': prePrepareItems.includes(a) }"
          @click="togglePrepare(a)"
        >
          {{ a }}
        </span>
      </div>
    </div>

    <!-- 底部预订确认或候补按钮 -->
    <div style="margin-top: 18px">
      <div
        v-if="submitError || bookingBlockReason"
        style="
          margin-bottom: 10px;
          padding: 9px 12px;
          border-radius: 6px;
          font-size: 12px;
          line-height: 1.5;
          background: rgba(166, 56, 46, 0.14);
          border: 1px solid rgba(208, 92, 82, 0.45);
          color: #f3c2bd;
        "
      >
        {{ submitError || bookingBlockReason }}
      </div>
      <button
        v-if="serviceType === 'DINING_WITH_MAHJONG' && currentSlotInfo && !currentSlotInfo.diningAvailable && avail.daysFromToday >= requiredAdvanceDays"
        class="btn-ghost"
        style="width: 100%; padding: 13px; border-color: var(--vermilion); color: #f0b8b3"
        @click="submitWaitlist"
      >
        本席已满 · 登记顺位候补名单
      </button>
      <button
        v-else
        class="btn-brass"
        style="width: 100%; padding: 13px"
        :style="bookingBlockReason || submitting ? { opacity: 0.55, cursor: 'not-allowed' } : {}"
        :disabled="Boolean(bookingBlockReason) || submitting"
        @click="submitBooking"
      >
        {{
          submitting
            ? '正在确认席位...'
            : serviceType === 'DINING_WITH_MAHJONG'
              ? '确认锁席 · 冻结 ¥1,000 备菜定金'
              : '确认预约棋牌雅席'
        }}
      </button>
    </div>
      </div>

      <!-- 我的预订与候补行程 -->
      <div class="booking-side">
        <div class="lacquer-card">
      <div class="section-header">
        <span class="section-title-cn">我的雅席与候补行程</span>
        <span class="section-sub-en">MY RESERVATIONS</span>
      </div>

      <div v-if="myBookings.length === 0 && myWaitlists.length === 0" style="font-size: 12px; color: var(--ink-secondary); text-align: center; padding: 14px 0">
        暂无预订或候补记录
      </div>

      <div
        v-for="b in myBookings"
        :key="'b-' + b.id"
        style="padding: 10px; border-radius: 6px; background: #12100d; border: 1px solid rgba(197, 160, 89, 0.16); margin-bottom: 8px"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-family: var(--font-num); font-size: 13px; font-weight: 600; color: var(--ink-light)">
            {{ b.booking_date }} · {{ b.time_slot === 'LUNCH' ? '午席' : '晚席' }}
          </span>
          <span style="font-size: 11px" :style="{ color: b.status === 'CONFIRMED' ? '#7ab88f' : b.status === 'COMPLETED' ? '#c5a059' : '#9c9181' }">
            {{ b.status === 'CONFIRMED' ? '已锁席' : b.status === 'COMPLETED' ? '已核销' : '已取消' }}
          </span>
        </div>
        <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 4px; display: flex; justify-content: space-between; align-items: center">
          <span>
            {{ b.service_type === 'DINING_WITH_MAHJONG' ? '私宴+棋牌' : '独立棋牌' }} · {{ b.guest_count }}位
            <template v-if="b.deposit_amount > 0">
              · 定金 ¥{{ b.deposit_amount }}({{ b.deposit_status === 'FROZEN' ? '冻结中' : b.deposit_status === 'APPLIED' ? '已抵扣' : b.deposit_status === 'REFUNDED' ? '已退还' : '已扣罚' }})
            </template>
          </span>
          <button
            v-if="b.status === 'CONFIRMED'"
            class="btn-ghost"
            style="padding: 3px 8px; font-size: 11px; border-color: rgba(217, 107, 92, 0.5); color: #f0b8b3"
            @click="handleCancelBooking(b)"
          >
            退席取消
          </button>
        </div>
      </div>

      <div
        v-for="w in myWaitlists"
        :key="'w-' + w.id"
        style="padding: 10px; border-radius: 6px; background: #16130e; border: 1px dashed rgba(197, 160, 89, 0.3); margin-bottom: 8px"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-family: var(--font-num); font-size: 12px; color: #e4cc97">
            [候补] {{ w.target_date }} · {{ w.time_slot === 'LUNCH' ? '午席' : '晚席' }} ({{ w.guest_count }}位)
          </span>
          <span style="font-size: 11px; color: #7ab88f" v-if="w.status === 'NOTIFIED'">已有空席待锁</span>
          <span style="font-size: 11px; color: var(--ink-secondary)" v-else>{{ w.status }}</span>
        </div>
        <div v-if="w.status === 'WAITING' || w.status === 'NOTIFIED'" style="margin-top: 6px; text-align: right">
          <button
            class="btn-ghost"
            style="padding: 3px 8px; font-size: 11px"
            @click="handleCancelWaitlist(w.id)"
          >
            撤销候补
          </button>
        </div>
      </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { clientApi } from '../api';

const props = defineProps<{ member: any; overview: any }>();
const emit = defineEmits(['refresh', 'toast']);

function formatLocalDate(dt = new Date()): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const todayStr = formatLocalDate(new Date());
const tomorrowStr = formatLocalDate(new Date(Date.now() + 86400000));

const serviceType = ref<'DINING_WITH_MAHJONG' | 'MAHJONG_ONLY'>('DINING_WITH_MAHJONG');
const bookingDate = ref(tomorrowStr);
const timeSlot = ref<'LUNCH' | 'DINNER'>('DINNER');
const selectedVenueId = ref<number | undefined>(undefined);
const guestCount = ref(8);
const dietaryTags = ref<string[]>([]);
const dietaryNotes = ref('');
const prePrepareItems = ref<string[]>([]);
const avail = ref<any>({});
const myBookings = ref<any[]>([]);
const myWaitlists = ref<any[]>([]);
const unreadMemberNotices = ref<any[]>([]);
const activeWaitlistNotice = computed(() =>
  myWaitlists.value.find((w) => w.status === 'NOTIFIED')
);

const dietaryOptions = [
  '海鲜过敏',
  '坚果过敏',
  '不吃牛肉',
  '不吃羊肉',
  '不吃香菜',
  '免葱姜蒜',
  '免辣',
  '少盐少油',
  '痛风低嘌呤',
  '清真饮食',
  '全素食',
];

const requiredAdvanceDays = computed(() => {
  if (serviceType.value !== 'DINING_WITH_MAHJONG') return 0;
  const diningRooms: any[] = (avail.value?.venues || avail.value?.allVenues || []).filter(
    (v: any) => v.has_dining_table === 1
  );
  if (diningRooms.length === 0) return 1;
  return Math.min(...diningRooms.map((v: any) => Number(v.min_advance_days_for_dining ?? 1)));
});

const quickDates = computed(() => {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const list = [];
  for (let i = 0; i < 5; i++) {
    const dt = new Date(Date.now() + i * 86400000);
    const dateStr = formatLocalDate(dt);
    const disabled = i < requiredAdvanceDays.value;
    list.push({
      dateStr,
      shortDate: dateStr.slice(5).replace('-', '.'),
      label: i === 0 ? '今日' : i === 1 ? '明日' : i === 2 ? '后日' : days[dt.getDay()],
      disabled,
    });
  }
  return list;
});

const minDate = computed(() =>
  formatLocalDate(new Date(Date.now() + requiredAdvanceDays.value * 86400000))
);
const currentSlotInfo = computed(() => avail.value?.slots?.[timeSlot.value]);
const eligibleSlotRooms = computed(() => {
  const rooms: any[] = currentSlotInfo.value?.rooms || [];
  return serviceType.value === 'DINING_WITH_MAHJONG'
    ? rooms.filter((r) => r.hasDining)
    : rooms.filter((r) => r.hasMahjong);
});
const maxGuestLimit = computed(() => {
  const rooms = eligibleSlotRooms.value;
  if (selectedVenueId.value) {
    const chosen = rooms.find((r) => r.venueId === selectedVenueId.value);
    if (chosen?.maxGuests) return Number(chosen.maxGuests);
  }
  if (rooms.length > 0) {
    return Math.max(...rooms.map((r) => Number(r.maxGuests || 12)));
  }
  return 16;
});

const selectableAssets = computed(() => {
  const list: string[] = [];
  for (const c of props.overview?.custodies || []) {
    if (c.status === 'STORED') list.push(`${c.item_name} (${c.remaining_qty}${c.unit})`);
  }
  for (const cg of props.overview?.cigars || []) {
    if (cg.remaining_count > 0) list.push(`${cg.cigar_name} (${cg.remaining_count}支)`);
  }
  return list;
});

const submitError = ref('');
const submitting = ref(false);

const bookingBlockReason = computed(() => {
  const slot = currentSlotInfo.value;
  if (!slot) return '';

  if (serviceType.value === 'DINING_WITH_MAHJONG') {
    if (avail.value?.daysFromToday < requiredAdvanceDays.value || slot.diningAdvanceAllowed === false) {
      return `私房菜需至少提前 ${requiredAdvanceDays.value} 日备席，请选择更远日期`;
    }
    if (!slot.diningAvailable) {
      return slot.diningOccupiedReason || '当前时段餐饮包厢已满，请切换时段或登记候补';
    }
    const principal = Number(props.member?.balancePrincipal || 0);
    if (principal < 1000) {
      return `当前储值本金 ¥${principal.toLocaleString()}，不足 ¥1,000 备菜定金，请先前往「吾境」充值后再锁席`;
    }
  } else if (Number(slot.availableMahjongCount || 0) <= 0) {
    return '当前时段棋牌包厢已全部预订，请切换午/晚席或更换日期';
  }

  if (selectedVenueId.value !== undefined) {
    const chosen = eligibleSlotRooms.value.find((r: any) => r.venueId === selectedVenueId.value);
    if (!chosen || !chosen.available) {
      return '所选包厢在当前时段不可用，请重新选择可用包厢或切换为智能分配';
    }
  }
  return '';
});

function syncMemberPrefs() {
  if (props.member?.dietaryPreferences) {
    const rawTags = props.member.dietaryPreferences.tags;
    dietaryTags.value = Array.isArray(rawTags) ? [...rawTags] : [];
    dietaryNotes.value = props.member.dietaryPreferences.notes || '';
  }
}

function selectQuickDate(dStr: string) {
  bookingDate.value = dStr;
  loadAvail();
}

function onSelectService(type: 'DINING_WITH_MAHJONG' | 'MAHJONG_ONLY') {
  serviceType.value = type;
  selectedVenueId.value = undefined;
  if (type === 'DINING_WITH_MAHJONG' && bookingDate.value < tomorrowStr) {
    bookingDate.value = tomorrowStr;
  }
  guestCount.value = type === 'DINING_WITH_MAHJONG' ? 8 : 4;
  loadAvail();
}

function toggleDietaryTag(tag: string) {
  const idx = dietaryTags.value.indexOf(tag);
  if (idx >= 0) dietaryTags.value.splice(idx, 1);
  else dietaryTags.value.push(tag);
}

function togglePrepare(item: string) {
  const idx = prePrepareItems.value.indexOf(item);
  if (idx >= 0) prePrepareItems.value.splice(idx, 1);
  else prePrepareItems.value.push(item);
}

async function loadAvail() {
  avail.value = await clientApi.getAvailability(bookingDate.value);
}

watch([timeSlot, avail, serviceType], () => {
  submitError.value = '';
  if (selectedVenueId.value !== undefined) {
    const stillOk = eligibleSlotRooms.value.some(
      (r: any) => r.venueId === selectedVenueId.value && r.available
    );
    if (!stillOk) {
      selectedVenueId.value = undefined;
    }
  }
});

async function loadMySchedule() {
  try {
    const res: any = await clientApi.getMyBookings();
    myBookings.value = res.bookings || [];
    myWaitlists.value = res.waitlists || [];
    unreadMemberNotices.value = (res.notifications || []).filter((n: any) => !n.is_read);
  } catch {
    // ignore if session refreshed
  }
}

async function jumpToWaitlistSlot(w: any) {
  serviceType.value = 'DINING_WITH_MAHJONG';
  bookingDate.value = w.target_date;
  timeSlot.value = w.time_slot;
  await loadAvail();
}

async function submitBooking() {
  if (submitting.value) return;
  submitError.value = '';
  if (bookingBlockReason.value) {
    submitError.value = bookingBlockReason.value;
    return;
  }
  submitting.value = true;
  try {
    await clientApi.createBooking({
      memberId: props.member.id,
      venueId: selectedVenueId.value,
      serviceType: serviceType.value,
      bookingDate: bookingDate.value,
      timeSlot: timeSlot.value,
      guestCount: guestCount.value,
      dietaryTags: dietaryTags.value,
      dietaryNotes: dietaryNotes.value,
      prePrepareItems: prePrepareItems.value,
      freezeDeposit: serviceType.value === 'DINING_WITH_MAHJONG',
      depositAmount: 1000,
    });
    selectedVenueId.value = undefined;
    alert('雅席已为您锁定，忌口叮嘱已同步主厨');
    emit('toast', '雅席已为您锁定，忌口叮嘱已同步主厨');
    await Promise.all([loadAvail(), loadMySchedule()]);
    emit('refresh');
  } catch (e: any) {
    submitError.value = e.message || '预订提交失败';
    alert(submitError.value);
    emit('toast', submitError.value);
  } finally {
    submitting.value = false;
  }
}

async function submitWaitlist() {
  try {
    await clientApi.joinWaitlist({
      memberId: props.member.id,
      targetDate: bookingDate.value,
      timeSlot: timeSlot.value,
      guestCount: guestCount.value,
      dietaryTags: dietaryTags.value,
      dietaryNotes: dietaryNotes.value,
    });
    alert('已登记候补席位，若有空出将第一时间通知阁下');
    emit('toast', '已登记候补席位，若有空出将第一时间通知阁下');
    await loadMySchedule();
  } catch (e: any) {
    alert(e.message);
    emit('toast', e.message);
  }
}

async function handleCancelBooking(b: any) {
  if (!confirm(`确认退订 ${b.booking_date} ${b.time_slot === 'LUNCH' ? '午席' : '晚席'}？提前一日以上退订将全额退还定金，当日退订将按会所规则扣罚定金。`)) {
    return;
  }
  try {
    const res: any = await clientApi.cancelBooking(b.id);
    emit('toast', res.message || '已取消预订');
    await Promise.all([loadAvail(), loadMySchedule()]);
    emit('refresh');
  } catch (e: any) {
    alert(e.message);
  }
}

async function handleCancelWaitlist(id: number) {
  try {
    await clientApi.cancelWaitlist(id);
    emit('toast', '已撤销候补登记');
    await loadMySchedule();
  } catch (e: any) {
    alert(e.message);
  }
}

watch(() => props.member?.id, syncMemberPrefs, { immediate: true });
onMounted(async () => {
  await Promise.all([loadAvail(), loadMySchedule()]);
});
</script>
