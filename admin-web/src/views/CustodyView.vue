<template>
  <div>
    <!-- 到期预警提醒 -->
    <div
      v-if="alerts.wineTeaAlerts.length || alerts.cigarAlerts.length"
      class="dietary-alert-box"
      style="margin-bottom: 18px"
    >
      <div class="dietary-alert-title">
        <span>私藏库适饮期与醇化预警</span>
        <span class="seal-pill">管库提醒</span>
      </div>
      <div style="font-size: 13px; color: var(--ink-primary); margin-top: 6px">
        未来 30 日内共有 <strong>{{ alerts.wineTeaAlerts.length }}</strong> 宗存酒/存茶、<strong>{{ alerts.cigarAlerts.length }}</strong> 宗寄养雪茄即将抵达适饮或复检周期，请执事致电贵宾安排品鉴。
      </div>
    </div>

    <el-tabs v-model="tab" type="border-card">
      <!-- 存酒存茶管理 -->
      <el-tab-pane label="酒窖与茶仓 · 寄存核销台账" name="wineTea">
        <div style="margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center">
          <span style="font-size: 12px; color: var(--ink-secondary)">支持精确至毫升 / 克 / 泡的余量核销与液面封存记录</span>
          <el-button type="primary" size="small" @click="depositDialog = true">登记贵宾自带茗酒入库</el-button>
        </div>
        <el-table :data="wineTeaList" size="small" stripe>
          <el-table-column prop="custody_no" label="库藏编号" width="145" />
          <el-table-column prop="member_name" label="所属贵宾" width="100" />
          <el-table-column label="品类" width="75">
            <template #default="{ row }">
              <el-tag size="small" :type="row.item_type === 'WINE' ? 'danger' : 'success'">
                {{ row.item_type === 'WINE' ? '佳酿' : '古茶' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="item_name" label="藏品名称" min-width="180" />
          <el-table-column prop="cabinet_location" label="专属仓位" width="135" />
          <el-table-column label="当前余量" width="130">
            <template #default="{ row }">
              <span style="font-family: var(--font-num); font-weight: 700; font-size: 14px">{{ row.remaining_qty }}</span>
              <span style="color: var(--ink-secondary)"> / {{ row.initial_qty }} {{ row.unit }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="expire_date" label="适饮期至" width="110" />
          <el-table-column prop="status" label="状态" width="95" />
          <el-table-column label="管库操作" width="150" fixed="right">
            <template #default="{ row }">
              <el-button v-if="row.status === 'STORED'" type="primary" link size="small" @click="openTakeModal(row)">
                取用核销
              </el-button>
              <el-button type="info" link size="small" @click="viewWineTeaLogs(row)">履历</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 雪茄吧寄养温湿度养护 -->
      <el-tab-pane label="雪茄房 · 恒温恒湿寄养与巡检" name="cigar">
        <el-table :data="cigarList" size="small" stripe>
          <el-table-column prop="custody_no" label="寄养编号" width="140" />
          <el-table-column prop="member_name" label="所属贵宾" width="95" />
          <el-table-column prop="cigar_name" label="雪茄品名与规制" min-width="195" />
          <el-table-column label="雪松木柜位" width="150">
            <template #default="{ row }">{{ row.humidor_code }} · {{ row.slot_no }}</template>
          </el-table-column>
          <el-table-column label="在库支数" width="105">
            <template #default="{ row }">
              <span style="font-family: var(--font-num); font-weight: 700; font-size: 14px">{{ row.remaining_count }}</span>
              <span style="color: var(--ink-secondary)"> / {{ row.initial_count }} 支</span>
            </template>
          </el-table-column>
          <el-table-column label="已醇化" width="95">
            <template #default="{ row }">
              <span style="font-family: var(--font-num); font-weight: 600">{{ row.agedDays }}</span> 天
            </template>
          </el-table-column>
          <el-table-column label="温湿度遥测" width="140">
            <template #default="{ row }">
              <span style="font-family: var(--font-num)">{{ row.current_temp }}°C / {{ row.current_humidity }}%RH</span>
            </template>
          </el-table-column>
          <el-table-column prop="care_status" label="养护状态" width="100" />
          <el-table-column label="侍茄师操作" width="170" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" link size="small" @click="openCigarCareModal(row)">巡检 / 取茄</el-button>
              <el-button type="info" link size="small" @click="viewCigarLogs(row)">日志</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <!-- 存酒取用核销弹窗 -->
    <el-dialog v-model="takeDialog" title="存酒 / 存茶取用核销（含液面封存纪要）" width="440px">
      <el-form label-width="95px">
        <el-form-item label="藏品名称">{{ currentWineTea?.item_name }}</el-form-item>
        <el-form-item label="取用方式">
          <el-radio-group v-model="takeForm.actionType">
            <el-radio value="TAKE_IN_STORE">席间品饮</el-radio>
            <el-radio value="TAKE_AWAY">封存携归</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item :label="`核销(${currentWineTea?.unit})`">
          <el-input-number v-model="takeForm.consumeQty" :min="0.1" :max="currentWineTea?.remaining_qty" :step="1" />
        </el-form-item>
        <el-form-item label="液面存证备注">
          <el-input v-model="takeForm.remark" placeholder="如：席间饮用 250ml，已充氮封膜拍照归仓" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="takeDialog = false">取消</el-button>
        <el-button type="primary" @click="submitTake">确认核销</el-button>
      </template>
    </el-dialog>

    <!-- 自带酒茶入库弹窗 -->
    <el-dialog v-model="depositDialog" title="登记贵宾自带佳酿 / 古茶入库" width="440px">
      <el-form label-width="95px">
        <el-form-item label="所属贵宾">
          <el-select v-model="depositForm.memberId" style="width: 100%">
            <el-option v-for="m in members" :key="m.id" :label="m.name" :value="m.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="藏品类别">
          <el-radio-group v-model="depositForm.itemType">
            <el-radio value="WINE">传世佳酿</el-radio>
            <el-radio value="TEA">古树茗茶</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="藏品全称"><el-input v-model="depositForm.itemName" /></el-form-item>
        <el-form-item label="专属仓位"><el-input v-model="depositForm.cabinetLocation" /></el-form-item>
        <el-form-item label="数量/单位">
          <el-input-number v-model="depositForm.initialQty" :min="1" style="width: 120px" />
          <el-input v-model="depositForm.unit" style="width: 80px; margin-left: 8px" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="depositDialog = false">取消</el-button>
        <el-button type="primary" @click="submitDeposit">确认入库</el-button>
      </template>
    </el-dialog>

    <!-- 雪茄养护/取茄弹窗 -->
    <el-dialog v-model="cigarDialog" title="雪茄房温湿度巡检 / 到店剪茄核销" width="460px">
      <el-form label-width="95px">
        <el-form-item label="雪茄名称">{{ currentCigar?.cigar_name }}</el-form-item>
        <el-form-item label="执行动作">
          <el-radio-group v-model="cigarForm.logType">
            <el-radio value="CARE_INSPECT">温湿度养护巡检</el-radio>
            <el-radio value="TASTING_USE">到店品鉴剪茄</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="取用支数" v-if="cigarForm.logType !== 'CARE_INSPECT'">
          <el-input-number v-model="cigarForm.takeCount" :min="1" :max="currentCigar?.remaining_count" />
        </el-form-item>
        <el-form-item label="柜内温度(°C)">
          <el-input-number v-model="cigarForm.temperature" :precision="1" :step="0.1" />
        </el-form-item>
        <el-form-item label="相对湿度(%RH)">
          <el-input-number v-model="cigarForm.humidity" :precision="1" :step="0.5" />
        </el-form-item>
        <el-form-item label="侍茄师评语">
          <el-input v-model="cigarForm.conditionNote" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="cigarDialog = false">取消</el-button>
        <el-button type="primary" @click="submitCigarCare">记录归档</el-button>
      </template>
    </el-dialog>

    <!-- 日志弹窗 -->
    <el-dialog v-model="logsDialog" title="私藏存取与养护历史档案" width="560px">
      <el-table :data="currentLogs" size="small">
        <el-table-column prop="created_at" label="时间" width="150" />
        <el-table-column label="动作" width="110">
          <template #default="{ row }">{{ row.action_type || row.log_type }}</template>
        </el-table-column>
        <el-table-column label="纪要详情">
          <template #default="{ row }">{{ row.remark || row.condition_note }}</template>
        </el-table-column>
        <el-table-column prop="operator_name" label="执事" width="90" />
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

const tab = ref('wineTea');
const wineTeaList = ref<any[]>([]);
const cigarList = ref<any[]>([]);
const members = ref<any[]>([]);
const alerts = ref<any>({ wineTeaAlerts: [], cigarAlerts: [] });

const takeDialog = ref(false);
const currentWineTea = ref<any>(null);
const takeForm = ref({ actionType: 'TAKE_IN_STORE', consumeQty: 1, remark: '' });

const depositDialog = ref(false);
const depositForm = ref({
  memberId: undefined as number | undefined,
  itemType: 'WINE',
  itemName: '',
  cabinetLocation: '',
  initialQty: 1,
  unit: '瓶',
});

const cigarDialog = ref(false);
const currentCigar = ref<any>(null);
const cigarForm = ref({ logType: 'CARE_INSPECT', takeCount: 1, temperature: 18.5, humidity: 68.0, conditionNote: '茄衣弹性极佳，已翻转透气' });

const logsDialog = ref(false);
const currentLogs = ref<any[]>([]);

async function loadAll() {
  const [wt, cg, al, ms] = await Promise.all([
    api.getWineTeaCustodies(),
    api.getCigars(),
    api.getCustodyAlerts(30),
    api.getMembers(),
  ]);
  wineTeaList.value = wt as any;
  cigarList.value = cg as any;
  alerts.value = al;
  members.value = ms as any;
}

function openTakeModal(row: any) {
  currentWineTea.value = row;
  takeForm.value = { actionType: 'TAKE_IN_STORE', consumeQty: Math.min(1, row.remaining_qty), remark: '' };
  takeDialog.value = true;
}

async function submitTake() {
  try {
    await api.takeWineTea(currentWineTea.value.id, takeForm.value);
    ElMessage.success('取用核销已归档');
    takeDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function submitDeposit() {
  try {
    await api.depositWineTea(depositForm.value);
    ElMessage.success('贵宾自带藏品已登记入库');
    depositDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function openCigarCareModal(row: any) {
  currentCigar.value = row;
  cigarForm.value = {
    logType: 'CARE_INSPECT',
    takeCount: 1,
    temperature: row.current_temp,
    humidity: row.current_humidity,
    conditionNote: '温湿度巡检正常，茄衣油润',
  };
  cigarDialog.value = true;
}

async function submitCigarCare() {
  try {
    await api.careOrTakeCigar(currentCigar.value.id, cigarForm.value);
    ElMessage.success('雪茄房巡检/取茄记录已保存');
    cigarDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function viewWineTeaLogs(row: any) {
  currentLogs.value = (await api.getWineTeaLogs(row.id)) as any;
  logsDialog.value = true;
}

async function viewCigarLogs(row: any) {
  currentLogs.value = (await api.getCigarLogs(row.id)) as any;
  logsDialog.value = true;
}

onMounted(loadAll);
</script>
