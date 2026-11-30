<template>
  <div>
    <!-- 三大馆藏切换 -->
    <div class="segmented-bar" style="grid-template-columns: repeat(3, 1fr)">
      <div class="segment-item" :class="{ active: subTab === 'wineTea' }" @click="subTab = 'wineTea'">
        名茶与酒窖
      </div>
      <div class="segment-item" :class="{ active: subTab === 'cigar' }" @click="subTab = 'cigar'">
        雪茄恒温柜
      </div>
      <div class="segment-item" :class="{ active: subTab === 'history' }" @click="subTab = 'history'">
        购藏消费录
      </div>
    </div>

    <!-- 1. 存酒/存茶窖藏 -->
    <div v-if="subTab === 'wineTea'">
      <div class="lacquer-card" v-if="!overview.custodies?.length">
        <div style="text-align: center; color: var(--ink-muted); font-size: 13px; padding: 20px 0">
          <div>阁下名下暂无寄存酒品或茶品</div>
          <button
            class="btn-brass"
            style="margin-top: 12px; padding: 7px 16px; font-size: 12px"
            @click="emit('navigate', 'home')"
          >
            前往雅集选购佳酿名茶 →
          </button>
        </div>
      </div>

      <div class="vault-cards-grid" v-if="overview.custodies?.length">
        <div class="lacquer-card" v-for="c in overview.custodies" :key="c.id">
        <div style="display: flex; justify-content: space-between; align-items: flex-start">
          <div>
            <span class="brass-badge" style="margin-bottom: 6px">
              {{ c.item_type === 'WINE' ? '佳酿窖藏' : '古树茶仓' }} · {{ c.cabinet_location }}
            </span>
            <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; color: var(--ink-light); margin-top: 4px">
              {{ c.item_name }}
            </div>
            <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 2px">
              档案编号 {{ c.custody_no }} · {{ c.vintage_spec || '精选批次' }}
            </div>
          </div>
          <span class="seal-badge" v-if="c.status === 'STORED'">在窖</span>
          <span class="brass-badge" v-else>{{ c.status }}</span>
        </div>

        <!-- 余量视觉刻度条 -->
        <div style="margin-top: 14px">
          <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 6px">
            <span style="color: var(--ink-secondary)">当前存余量</span>
            <span style="font-family: var(--font-num); font-size: 15px; font-weight: 600; color: var(--brass-light)">
              {{ c.remaining_qty }} / {{ c.initial_qty }} {{ c.unit }}
            </span>
          </div>
          <div style="height: 4px; background: #100e0b; border-radius: 2px; overflow: hidden">
            <div
              style="height: 100%; background: linear-gradient(90deg, #9e7a36, #dec082)"
              :style="{ width: `${Math.min(100, Math.round((c.remaining_qty / c.initial_qty) * 100))}%` }"
            ></div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--ink-muted); margin-top: 6px">
            <span>入窖时间 {{ c.created_at?.slice(0, 10) }}</span>
            <span>适饮/保管期至 {{ c.expire_date }}</span>
          </div>
        </div>
        </div>
      </div>

      <!-- 存取核销历史 -->
      <div class="lacquer-card" v-if="overview.custodyLogs?.length">
        <div class="section-header">
          <span class="section-title-cn">侍酒师核销与流转志</span>
          <span class="section-sub-en">CELLAR LOGS</span>
        </div>
        <div
          v-for="log in overview.custodyLogs"
          :key="log.id"
          style="padding: 10px 0; border-bottom: 1px solid rgba(197, 160, 89, 0.08); font-size: 12px"
        >
          <div style="display: flex; justify-content: space-between; color: var(--ink-light)">
            <span style="font-family: var(--font-serif)">{{ log.item_name }}</span>
            <span style="font-family: var(--font-num); color: var(--brass)">
              {{ log.action_type }} · {{ log.change_qty }}{{ log.unit }}
            </span>
          </div>
          <div style="color: var(--ink-secondary); font-size: 11px; margin-top: 3px">
            {{ log.remark }} ({{ log.created_at?.slice(0, 16) }})
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 雪茄寄养 & 侍茄品鉴手账 -->
    <div v-if="subTab === 'cigar'">
      <div class="lacquer-card" v-if="!overview.cigars?.length">
        <div style="text-align: center; color: var(--ink-muted); font-size: 13px; padding: 18px 0">
          <div>暂未登记雪茄恒温柜寄养记录</div>
          <button
            class="btn-brass"
            style="margin-top: 12px; padding: 7px 16px; font-size: 12px"
            @click="emit('navigate', 'home')"
          >
            前往雅集选购雪茄入柜 →
          </button>
        </div>
      </div>

      <div class="vault-cards-grid" v-if="overview.cigars?.length">
        <div class="lacquer-card" v-for="cg in overview.cigars" :key="cg.id">
        <div style="display: flex; justify-content: space-between; align-items: flex-start">
          <div>
            <span class="brass-badge">{{ cg.humidor_code }} · {{ cg.slot_no }}</span>
            <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; margin-top: 6px">
              {{ cg.cigar_name }}
            </div>
            <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 2px">
              环径规格 {{ cg.vitola_spec || '52 × 150mm' }} · 入柜 {{ cg.checkin_date }}
            </div>
          </div>
          <div style="text-align: right">
            <div style="font-family: var(--font-num); font-size: 20px; font-weight: 700; color: var(--brass-light)">
              {{ cg.agedDays }} <span style="font-size: 11px; font-weight: 400">日</span>
            </div>
            <div style="font-size: 10px; color: var(--ink-muted)">恒温醇化</div>
          </div>
        </div>

        <div
          style="
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8px;
            margin-top: 14px;
            padding-top: 12px;
            border-top: 1px solid rgba(197, 160, 89, 0.12);
            text-align: center;
          "
        >
          <div>
            <div style="font-size: 10px; color: var(--ink-secondary)">在柜存余</div>
            <div style="font-family: var(--font-num); font-size: 15px; font-weight: 600; margin-top: 2px">
              {{ cg.remaining_count }} / {{ cg.initial_count }} 支
            </div>
          </div>
          <div>
            <div style="font-size: 10px; color: var(--ink-secondary)">实时温度</div>
            <div style="font-family: var(--font-num); font-size: 15px; font-weight: 600; color: #7ab88f; margin-top: 2px">
              {{ cg.current_temp }}°C
            </div>
          </div>
          <div>
            <div style="font-size: 10px; color: var(--ink-secondary)">相对湿度</div>
            <div style="font-family: var(--font-num); font-size: 15px; font-weight: 600; color: #7ab88f; margin-top: 2px">
              {{ cg.current_humidity }}%RH
            </div>
          </div>
        </div>
        </div>
      </div>

      <!-- 宣纸质感：侍茄品鉴手账 -->
      <div class="parchment-card">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #d8cebc; padding-bottom: 10px; margin-bottom: 12px">
          <div>
            <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 700; color: #1a1713">
              侍茄品鉴手账
            </div>
            <div style="font-size: 11px; color: #7a6f5d">记录每一次灰落雪松与威士忌的交响</div>
          </div>
          <button
            class="btn-brass"
            style="padding: 6px 12px; font-size: 11px"
            @click="showNoteForm = !showNoteForm"
          >
            {{ showNoteForm ? '收起手账' : '撰录品鉴' }}
          </button>
        </div>

        <div v-if="showNoteForm" style="background: #ebe3d5; padding: 14px; border-radius: 8px; margin-bottom: 14px">
          <input
            v-model="noteForm.cigarName"
            class="field-input"
            style="background: #fff; color: #1a1713; margin-bottom: 8px"
            placeholder="雪茄款式（如 Cohiba Siglo VI）"
          />
          <div class="form-two-col" style="margin-bottom: 8px">
            <select v-model="noteForm.cutType" class="field-input" style="background: #fff; color: #1a1713">
              <option value="平剪">剪口：双刃平剪</option>
              <option value="V剪">剪口：深V楔形剪</option>
              <option value="打孔">剪口：钻孔器</option>
            </select>
            <input
              v-model="noteForm.pairingDrink"
              class="field-input"
              style="background: #fff; color: #1a1713"
              placeholder="佐饮（如 麦卡伦18年）"
            />
          </div>
          <div style="margin-bottom: 8px">
            <span
              v-for="tag in flavorOptions"
              :key="tag"
              class="tag-pill"
              :style="{
                background: noteForm.flavorTags.includes(tag) ? '#1a1713' : '#f7f3eb',
                color: noteForm.flavorTags.includes(tag) ? '#f0d78c' : '#5c5243',
              }"
              @click="toggleFlavor(tag)"
            >
              {{ tag }}
            </span>
          </div>
          <textarea
            v-model="noteForm.reviewContent"
            rows="2"
            class="field-input"
            style="background: #fff; color: #1a1713"
            placeholder="记录前、中、尾段香气演进与吸阻表现..."
          />
          <button class="btn-brass" style="width: 100%; margin-top: 8px" @click="submitNote">
            归档至私人品鉴手账
          </button>
        </div>

        <div
          v-for="n in overview.tastingNotes"
          :key="n.id"
          style="padding: 10px 0; border-bottom: 1px dashed #d5cab6"
        >
          <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; color: #1a1713">
            <span style="font-family: var(--font-serif)">{{ n.cigar_name }}</span>
            <span style="color: #9e7a36">{{ '★'.repeat(n.rating) }}</span>
          </div>
          <div style="font-size: 11px; color: #7a6f5d; margin-top: 3px">
            {{ n.tasting_date }} · {{ n.cut_type }} · 佐饮：{{ n.pairing_drink || '古树熟普' }}
          </div>
          <div style="font-size: 12px; color: #2c261e; margin-top: 6px; line-height: 1.6">
            “{{ n.review_content }}”
          </div>
        </div>
      </div>
    </div>

    <!-- 3. 历次购酒购茶消费全档案 -->
    <div v-if="subTab === 'history'">
      <!-- 线上购藏待核单 -->
      <div class="lacquer-card" v-if="overview.onlineOrders?.length">
        <div class="section-header">
          <span class="section-title-cn">线上购藏支付单</span>
          <span class="section-sub-en">ONLINE ORDERS</span>
        </div>
        <div
          v-for="oo in overview.onlineOrders"
          :key="oo.id"
          style="padding: 12px 0; border-bottom: 1px solid rgba(197, 160, 89, 0.1)"
        >
          <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px">
            <span style="font-family: var(--font-serif); font-size: 13.5px; font-weight: 600; color: var(--ink-light)">
              {{ (oo.items || []).map((i: any) => `${i.productName} × ${i.quantity}`).join('、') || oo.online_order_no }}
            </span>
            <span style="font-family: var(--font-num); font-size: 14px; font-weight: 600; color: var(--brass-light)">
              ¥{{ Number(oo.payable_amount || 0).toLocaleString() }}
            </span>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: var(--ink-secondary); margin-top: 5px; gap: 8px; flex-wrap: wrap">
            <span>
              单号 {{ oo.online_order_no }} · {{ oo.pay_channel === 'WECHAT' ? '微信支付' : oo.pay_channel === 'ALIPAY' ? '支付宝' : oo.pay_channel }}
              · {{ oo.created_at?.slice(0, 16) }}
            </span>
            <div style="display: flex; align-items: center; gap: 8px">
              <span
                class="brass-badge"
                :style="{
                  color: oo.status === 'CONFIRMED' ? '#7ab88f' : oo.status === 'PENDING' ? 'var(--brass-light)' : '#d96b5c',
                }"
              >
                {{
                  oo.status === 'PENDING'
                    ? '待核实收款'
                    : oo.status === 'CONFIRMED'
                    ? `已入账 (${oo.settled_order_no || '已成单'})`
                    : oo.status === 'CANCELLED'
                    ? '已取消'
                    : '已驳回'
                }}
              </span>
              <button
                v-if="oo.status === 'PENDING'"
                class="btn-ghost"
                style="padding: 2px 8px; font-size: 10px; color: #d96b5c"
                @click="cancelPendingOnlineOrder(oo)"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">历次购酒 · 购茶 · 雪茄台账</span>
          <span class="section-sub-en">ACQUISITION ARCHIVE</span>
        </div>
        <div v-if="!overview.purchaseHistory?.length" style="color: var(--ink-muted); font-size: 13px; text-align: center; padding: 16px 0">
          暂无历史购藏记录
        </div>
        <div
          v-for="item in overview.purchaseHistory"
          :key="item.id"
          style="padding: 12px 0; border-bottom: 1px solid rgba(197, 160, 89, 0.1)"
        >
          <div style="display: flex; justify-content: space-between; align-items: baseline">
            <span style="font-family: var(--font-serif); font-size: 14px; font-weight: 600">
              {{ item.product_name }} × {{ item.quantity }}
            </span>
            <span style="font-family: var(--font-num); font-size: 15px; font-weight: 600; color: var(--brass-light)">
              ¥{{ Number(item.subtotal_amount).toLocaleString() }}
            </span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--ink-secondary); margin-top: 4px">
            <span>单号 {{ item.order_no }} · {{ item.created_at?.slice(0, 16) }}</span>
            <span style="color: var(--brass)">
              {{ item.consume_mode === 'INTO_CUSTODY' ? '已转入私窖寄养' : item.consume_mode === 'TAKEAWAY' ? '礼盒提取' : '当席品鉴' }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { clientApi } from '../api';

const props = defineProps<{ member: any; overview: any }>();
const emit = defineEmits(['refresh', 'toast', 'navigate']);

const subTab = ref<'wineTea' | 'cigar' | 'history'>('wineTea');
const showNoteForm = ref(false);
const flavorOptions = ['雪松木', '奶油坚果', '烘焙咖啡', '黑可可', '皮革', '白胡椒', '太妃蜜甜'];

const noteForm = ref({
  cigarName: '',
  cutType: 'V剪',
  drawRating: 5,
  flavorTags: [] as string[],
  pairingDrink: '',
  rating: 5,
  reviewContent: '',
});

function toggleFlavor(tag: string) {
  const idx = noteForm.value.flavorTags.indexOf(tag);
  if (idx >= 0) noteForm.value.flavorTags.splice(idx, 1);
  else noteForm.value.flavorTags.push(tag);
}

async function submitNote() {
  if (!noteForm.value.cigarName.trim()) {
    alert('请填写品鉴雪茄名称');
    return;
  }
  await clientApi.addTastingNote({
    memberId: props.member.id,
    ...noteForm.value,
  });
  alert('品鉴手账已归档入册');
  emit('toast', '品鉴手账已归档入册');
  showNoteForm.value = false;
  noteForm.value.cigarName = '';
  noteForm.value.pairingDrink = '';
  noteForm.value.reviewContent = '';
  emit('refresh');
}

async function cancelPendingOnlineOrder(oo: any) {
  if (!confirm(`确认取消待支付线上购藏单 ${oo.online_order_no}？`)) return;
  try {
    await clientApi.cancelOnlineOrder(oo.id);
    emit('toast', '已取消该线上购藏单');
    emit('refresh');
  } catch (err: any) {
    alert(err.message || '取消失败');
  }
}
</script>
