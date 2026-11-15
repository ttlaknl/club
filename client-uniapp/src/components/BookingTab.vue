<template>
  <div>
    <!-- 顶部业态切换：壹号私宴厅 vs 独立棋牌室 -->
    <div class="segmented-bar" style="grid-template-columns: 1fr 1fr">
      <div
        class="segment-item"
        :class="{ active: serviceType === 'DINING_WITH_MAHJONG' }"
        @click="onSelectService('DINING_WITH_MAHJONG')"
      >
        澜庭私宴 · 含壹号棋牌
      </div>
      <div
        class="segment-item"
        :class="{ active: serviceType === 'MAHJONG_ONLY' }"
        @click="onSelectService('MAHJONG_ONLY')"
      >
        竹韵茗战 · 独立棋牌室
      </div>
    </div>

    <!-- 横向7日宣纸日历选择条 -->
    <div class="lacquer-card">
      <div class="section-header">
        <span class="section-title-cn">择日候席</span>
        <span style="font-size: 11px; color: var(--brass)">
          {{ serviceType === 'DINING_WITH_MAHJONG' ? '私房菜仅设一席 · 须至少提前一日预订' : '含餐厅共设两桌棋牌 · 实时锁席' }}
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

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">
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
                ● 壹号「澜庭」可预订（含餐桌+棋牌）
              </span>
              <span v-else style="color: #d96b5c">
                ● {{ avail.slots[slotKey].diningOccupiedReason }}
              </span>
            </template>
            <template v-else>
              <span v-if="avail.slots[slotKey].availableMahjongCount > 0" style="color: #7ab88f">
                ● 尚余 {{ avail.slots[slotKey].availableMahjongCount }} 席棋牌可约
              </span>
              <span v-else style="color: #d96b5c">● 本时段两桌棋牌均已满席</span>
            </template>
          </div>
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
          <button class="btn-ghost" style="padding: 4px 10px" @click="guestCount = Math.min(16, guestCount + 1)">+</button>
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
      <button
        v-if="serviceType === 'DINING_WITH_MAHJONG' && currentSlotInfo && !currentSlotInfo.diningAvailable && avail.daysFromToday >= 1"
        class="btn-ghost"
        style="width: 100%; padding: 13px; border-color: var(--vermilion); color: #f0b8b3"
        @click="submitWaitlist"
      >
        本席已满 · 登记顺位候补名单
      </button>
      <button v-else class="btn-brass" style="width: 100%; padding: 13px" @click="submitBooking">
        {{ serviceType === 'DINING_WITH_MAHJONG' ? '确认锁席 · 冻结 ¥1,000 备菜定金' : '确认预约棋牌雅席' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { clientApi } from '../api';

const props = defineProps<{ member: any; overview: any }>();
const emit = defineEmits(['refresh', 'toast']);

const todayStr = new Date().toISOString().slice(0, 10);
const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

const serviceType = ref<'DINING_WITH_MAHJONG' | 'MAHJONG_ONLY'>('DINING_WITH_MAHJONG');
const bookingDate = ref(tomorrowStr);
const timeSlot = ref<'LUNCH' | 'DINNER'>('DINNER');
const guestCount = ref(8);
const dietaryTags = ref<string[]>([]);
const dietaryNotes = ref('');
const prePrepareItems = ref<string[]>([]);
const avail = ref<any>({});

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

const quickDates = computed(() => {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const list = [];
  for (let i = 0; i < 5; i++) {
    const dt = new Date(Date.now() + i * 86400000);
    const dateStr = dt.toISOString().slice(0, 10);
    const disabled = serviceType.value === 'DINING_WITH_MAHJONG' && i === 0;
    list.push({
      dateStr,
      shortDate: dateStr.slice(5).replace('-', '.'),
      label: i === 0 ? '今日' : i === 1 ? '明日' : i === 2 ? '后日' : days[dt.getDay()],
      disabled,
    });
  }
  return list;
});

const minDate = computed(() => (serviceType.value === 'DINING_WITH_MAHJONG' ? tomorrowStr : todayStr));
const currentSlotInfo = computed(() => avail.value?.slots?.[timeSlot.value]);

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

async function submitBooking() {
  try {
    await clientApi.createBooking({
      memberId: props.member.id,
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
    alert('雅席已为您锁定，忌口叮嘱已同步主厨');
    emit('toast', '雅席已为您锁定，忌口叮嘱已同步主厨');
    await loadAvail();
    emit('refresh');
  } catch (e: any) {
    alert(e.message);
    emit('toast', e.message);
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
  } catch (e: any) {
    alert(e.message);
    emit('toast', e.message);
  }
}

watch(() => props.member?.id, syncMemberPrefs, { immediate: true });
onMounted(loadAvail);
</script>
