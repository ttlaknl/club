<template>
  <div>
    <el-card shadow="never" style="margin-bottom: 18px">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
        <div>
          <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; letter-spacing: 1px">
            会所尊享活动配置中心（赠送现金礼金 · 赠送礼遇积分 · 赠送实物藏品）
          </div>
          <div style="font-size: 12px; color: var(--ink-secondary); margin-top: 4px">
            在此配置的储值与满赠活动将实时同步至「会员移动端个人中心」与「执事手机收银台」，达标自动派发礼金、积分及实物入库。
          </div>
        </div>
        <el-button type="primary" @click="openCreateModal">新建尊享营销活动</el-button>
      </div>
    </el-card>

    <el-card shadow="never">
      <el-table :data="campaigns" size="small" stripe>
        <el-table-column prop="campaign_code" label="活动编号" width="135" />
        <el-table-column label="活动名称与角标" min-width="190">
          <template #default="{ row }">
            <div style="font-family: var(--font-serif); font-weight: 600; font-size: 14px">
              {{ row.title }}
              <span v-if="row.badge_text" class="seal-pill" style="margin-left: 6px; font-size: 10px">{{ row.badge_text }}</span>
            </div>
            <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 2px">{{ row.description }}</div>
          </template>
        </el-table-column>
        <el-table-column label="活动类型" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="row.campaign_type === 'RECHARGE_PROMO' ? 'warning' : 'success'">
              {{ typeLabels[row.campaign_type] || row.campaign_type }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="触发门槛" width="115">
          <template #default="{ row }">
            <span style="font-family: var(--font-num); font-weight: 700; font-size: 14px">
              ¥{{ Number(row.threshold_amount).toLocaleString() }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="赠送现金礼金" width="120">
          <template #default="{ row }">
            <span v-if="row.bonus_cash > 0" style="font-family: var(--font-num); font-weight: 700; color: #8c6928; font-size: 14px">
              + ¥{{ Number(row.bonus_cash).toLocaleString() }}
            </span>
            <span v-else style="color: #999">-</span>
          </template>
        </el-table-column>
        <el-table-column label="赠送礼遇积分" width="120">
          <template #default="{ row }">
            <span v-if="row.bonus_points > 0" style="font-family: var(--font-num); font-weight: 700; color: #4f7842; font-size: 14px">
              + {{ Number(row.bonus_points).toLocaleString() }} 分
            </span>
            <span v-else style="color: #999">-</span>
          </template>
        </el-table-column>
        <el-table-column label="赠送实物藏品/礼品" min-width="190">
          <template #default="{ row }">
            <span v-if="row.gift_name && row.gift_qty > 0" style="color: var(--vermilion); font-weight: 600">
              {{ row.gift_name }} × {{ row.gift_qty }}
            </span>
            <span v-else style="color: #999">无实物赠品</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-switch
              :model-value="row.is_active === 1"
              @change="(val: any) => toggleActive(row, val)"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="openEditModal(row)">编辑</el-button>
            <el-button type="danger" link size="small" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 新建/编辑活动弹窗 -->
    <el-dialog v-model="dialogVisible" :title="editingId ? '编辑尊享营销活动' : '新建尊享营销活动'" width="540px">
      <el-form label-width="115px">
        <el-form-item label="活动名称">
          <el-input v-model="form.title" placeholder="如：中秋雅集储值礼遇" />
        </el-form-item>
        <el-form-item label="活动类型">
          <el-select v-model="form.campaign_type" style="width: 100%">
            <el-option label="储值满赠礼遇 (RECHARGE_PROMO)" value="RECHARGE_PROMO" />
            <el-option label="单笔消费满额礼 (CONSUME_GIFT)" value="CONSUME_GIFT" />
            <el-option label="新贵宾入会礼 (NEW_MEMBER)" value="NEW_MEMBER" />
            <el-option label="岁时节庆特惠 (FESTIVAL)" value="FESTIVAL" />
          </el-select>
        </el-form-item>
        <el-form-item label="触发门槛金额">
          <el-input-number v-model="form.threshold_amount" :min="0" :step="5000" style="width: 220px" />
          <span style="margin-left: 8px; font-size: 12px; color: var(--ink-secondary)">元 (CNY)</span>
        </el-form-item>
        <el-form-item label="赠送现金礼金">
          <el-input-number v-model="form.bonus_cash" :min="0" :step="500" style="width: 220px" />
          <span style="margin-left: 8px; font-size: 12px; color: var(--ink-secondary)">元（直接计入会员礼金余额）</span>
        </el-form-item>
        <el-form-item label="赠送礼遇积分">
          <el-input-number v-model="form.bonus_points" :min="0" :step="100" style="width: 220px" />
          <span style="margin-left: 8px; font-size: 12px; color: var(--ink-secondary)">分（直接计入会员可用积分）</span>
        </el-form-item>
        <el-form-item label="赠送实物礼品">
          <el-select
            v-model="form.gift_product_id"
            clearable
            placeholder="从会所商品库选择赠送藏品（可选）"
            style="width: 100%"
            @change="onGiftProductChange"
          >
            <el-option
              v-for="p in products"
              :key="p.id"
              :label="`${p.name} (库存:${p.stock_qty}${p.unit})`"
              :value="p.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="自定义礼品名" v-if="!form.gift_product_id">
          <el-input v-model="form.gift_name" placeholder="或直接填写定制伴手礼名称（无礼品可留空）" />
        </el-form-item>
        <el-form-item label="赠送礼品数量" v-if="form.gift_product_id || form.gift_name">
          <el-input-number v-model="form.gift_qty" :min="1" :max="99" />
        </el-form-item>
        <el-form-item label="尊享角标文字">
          <el-input v-model="form.badge_text" placeholder="如：晋升黑金 / 雅集甄选 / 限时礼遇" />
        </el-form-item>
        <el-form-item label="活动规则描述">
          <el-input v-model="form.description" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitCampaign">保存活动配置</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const campaigns = ref<any[]>([]);
const products = ref<any[]>([]);
const dialogVisible = ref(false);
const editingId = ref<number | null>(null);

const typeLabels: Record<string, string> = {
  RECHARGE_PROMO: '储值满赠',
  CONSUME_GIFT: '消费满赠',
  NEW_MEMBER: '新客入会礼',
  FESTIVAL: '节庆雅集',
};

const form = ref({
  title: '',
  campaign_type: 'RECHARGE_PROMO',
  threshold_amount: 30000,
  bonus_cash: 4000,
  bonus_points: 1800,
  gift_product_id: undefined as number | undefined,
  gift_name: '',
  gift_qty: 1,
  badge_text: '雅集甄选',
  description: '',
  is_active: true,
});

async function loadAll() {
  const [c, p] = await Promise.all([api.getCampaigns(), api.getProducts()]);
  campaigns.value = c as any;
  products.value = p as any;
}

function openCreateModal() {
  editingId.value = null;
  form.value = {
    title: '',
    campaign_type: 'RECHARGE_PROMO',
    threshold_amount: 20000,
    bonus_cash: 2500,
    bonus_points: 1000,
    gift_product_id: undefined,
    gift_name: '',
    gift_qty: 1,
    badge_text: '限时礼遇',
    description: '',
    is_active: true,
  };
  dialogVisible.value = true;
}

function openEditModal(row: any) {
  editingId.value = row.id;
  form.value = {
    title: row.title,
    campaign_type: row.campaign_type,
    threshold_amount: row.threshold_amount,
    bonus_cash: row.bonus_cash,
    bonus_points: row.bonus_points,
    gift_product_id: row.gift_product_id || undefined,
    gift_name: row.gift_name || '',
    gift_qty: row.gift_qty || 1,
    badge_text: row.badge_text || '',
    description: row.description || '',
    is_active: row.is_active === 1,
  };
  dialogVisible.value = true;
}

function onGiftProductChange(prodId: number) {
  const p = products.value.find((x) => x.id === prodId);
  if (p) {
    form.value.gift_name = `${p.name} (${p.unit})`;
  }
}

async function submitCampaign() {
  if (!form.value.title.trim()) {
    ElMessage.warning('请填写活动名称');
    return;
  }
  try {
    if (editingId.value) {
      await api.updateCampaign(editingId.value, form.value);
      ElMessage.success('活动配置已更新');
    } else {
      await api.createCampaign(form.value);
      ElMessage.success('新营销活动已发布并同步至会员端与收银端');
    }
    dialogVisible.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function toggleActive(row: any, active: boolean) {
  try {
    await api.updateCampaign(row.id, { ...row, is_active: active });
    ElMessage.success(active ? '活动已启用' : '活动已停用');
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleDelete(row: any) {
  try {
    await ElMessageBox.confirm(`确认删除活动「${row.title}」？`, '删除确认');
    await api.deleteCampaign(row.id);
    ElMessage.success('已删除');
    await loadAll();
  } catch {
    // cancel
  }
}

onMounted(loadAll);
</script>
