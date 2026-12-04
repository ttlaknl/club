<template>
  <div>
    <el-tabs v-model="activeTab" type="border-card">
      <!-- Tab 1: 贵宾会籍名册与引荐关系管理 -->
      <el-tab-pane label="贵宾会籍名册与引荐绑定" name="members">
        <div style="display: flex; justify-content: space-between; margin-bottom: 16px; gap: 12px; flex-wrap: wrap">
          <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap; flex: 1; min-width: 0">
            <el-input
              v-model="searchQ"
              placeholder="输入姓名 / 会籍号 / 手机尾号3位或完整号码检索"
              style="width: 100%; max-width: 340px"
              clearable
              @keyup.enter="loadMembers"
            />
            <el-button type="primary" @click="loadMembers">检索名册</el-button>
          </div>
          <el-button type="primary" @click="newMemberDialog = true">开立新会员籍</el-button>
        </div>

        <el-table :data="members" size="small" stripe>
          <el-table-column prop="memberNo" label="会籍编号" width="115" />
          <el-table-column prop="name" label="贵宾尊称" width="100" />
          <el-table-column label="联系电话" width="145">
            <template #default="{ row }">
              <span style="font-family: var(--font-num); font-weight: 600; font-size: 13px; padding: 2px 8px; background: #f2ece0; border: 1px solid #d8cebc; border-radius: 3px">
                {{ row.phoneObfuscated }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="会籍等级" width="115">
            <template #default="{ row }">
              <div>{{ row.level }}</div>
              <el-tag v-if="row.status === 'FROZEN'" size="small" type="danger" style="margin-top: 2px">已冻结</el-tag>
              <el-tag v-else-if="row.payPwdFailCount >= 5" size="small" type="warning" style="margin-top: 2px">密码已锁</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="一级引荐人" width="150">
            <template #default="{ row }">
              <div style="display: flex; align-items: center; gap: 6px">
                <span>{{ row.referrer?.name || '创始会籍' }}</span>
                <el-button type="primary" link size="small" @click="openBindReferrer(row)">
                  人工绑定
                </el-button>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="储值总额 (本金 / 礼金)" width="175">
            <template #default="{ row }">
              <strong style="font-family: var(--font-num); font-size: 15px">¥{{ row.totalBalance.toLocaleString() }}</strong>
              <div style="font-size: 11px; color: var(--ink-secondary)">
                本金 ¥{{ row.balancePrincipal.toLocaleString() }} / 礼金 ¥{{ row.balanceBonus.toLocaleString() }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="礼遇积分" width="90">
            <template #default="{ row }">
              <span style="font-family: var(--font-num); font-weight: 600">{{ row.pointsBalance.toLocaleString() }}</span>
            </template>
          </el-table-column>
          <el-table-column label="董事白名单挂账" width="135">
            <template #default="{ row }">
              <span v-if="row.creditLimit > 0" style="font-family: var(--font-num)">
                已挂 ¥{{ row.creditUsed }} / 限 ¥{{ row.creditLimit }}
              </span>
              <span v-else style="color: #999">未授信</span>
            </template>
          </el-table-column>
          <el-table-column label="执事操作" width="320" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" link size="small" @click="openRecharge(row)">案头储值</el-button>
              <el-button type="warning" link size="small" @click="copyMemberInviteLink(row)">复制引荐链接</el-button>
              <el-button type="info" link size="small" @click="openResetPwd(row)">重置密码</el-button>
              <el-button v-if="row.creditUsed > 0" type="success" link size="small" @click="handleSettleCredit(row)">
                月结清账
              </el-button>
              <el-button
                v-if="currentStaff?.role === 'SUPER_ADMIN'"
                type="danger"
                link
                size="small"
                @click="openDecryptPhone(row)"
              >
                董事长调阅
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 2: 后台全链路族谱与严格一级返点规则 -->
      <el-tab-pane label="全链路引荐族谱与一级返点规则" name="tree">
        <el-row :gutter="22">
          <el-col :span="11">
            <div style="padding: 12px 16px; background: #f8f4ec; border: 1px solid var(--border-stone); border-left: 3px solid var(--brass); margin-bottom: 14px; font-size: 12px; line-height: 1.7">
              <strong>严格一级分销与视野隔离说明：</strong><br />
              我引荐 A 消费，仅我获积分；A 引荐 B 消费，仅 A 获积分，我不获积分。会员端 A 仅可见 B，绝不可见 C；唯管理后台可查阅完整引荐关系树并支持人工调整绑定。
            </div>
            <el-tree :data="referralTree" :props="{ label: 'name', children: 'children' }" default-expand-all>
              <template #default="{ data }">
                <div style="display: flex; align-items: center; gap: 10px; font-size: 13px">
                  <el-tag size="small" :type="data.level === 'BLACK' ? 'warning' : 'info'">{{ data.level }}</el-tag>
                  <strong style="font-family: var(--font-serif)">{{ data.name }}</strong>
                  <span style="font-family: var(--font-num); color: var(--ink-secondary)">({{ data.memberNo }})</span>
                  <span style="font-family: var(--font-num); color: #8c6928">累计消费 ¥{{ Number(data.selfTotalSpend).toLocaleString() }}</span>
                  <span style="font-family: var(--font-num); color: #4f7842">积分 {{ data.pointsBalance }}</span>
                </div>
              </template>
            </el-tree>
          </el-col>
          <el-col :span="13">
            <div style="font-family: var(--font-serif); font-weight: 600; margin-bottom: 12px; letter-spacing: 1px">
              各业务品类积分返还系数配置（严格一级）
            </div>
            <el-table :data="configs" size="small" border>
              <el-table-column prop="category_scope" label="业务品类" width="95" />
              <el-table-column label="自购返积分率" width="120">
                <template #default="{ row }">
                  <el-input-number v-model="row.self_ratio" :step="0.01" :min="0" :max="1" size="small" style="width: 100px" />
                </template>
              </el-table-column>
              <el-table-column label="一级直推返点率" width="130">
                <template #default="{ row }">
                  <el-input-number v-model="row.level1_ratio" :step="0.01" :min="0" :max="1" size="small" style="width: 100px" />
                </template>
              </el-table-column>
              <el-table-column label="1积分抵现(元)" width="115">
                <template #default="{ row }">
                  <el-input-number v-model="row.points_to_rmb_rate" :step="0.1" :min="0.1" size="small" style="width: 95px" />
                </template>
              </el-table-column>
              <el-table-column label="保存" width="80">
                <template #default="{ row }">
                  <el-button type="primary" size="small" @click="saveConfig(row)">保存</el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- Tab 3: 转赠契约与安全审计日志 -->
      <el-tab-pane label="私藏转赠契约与安全审计日志" name="audit">
        <el-row :gutter="18">
          <el-col :span="12">
            <div style="font-family: var(--font-serif); font-weight: 600; margin-bottom: 10px">资产转赠过户契约（储值本金 / 佳酿 / 雪茄）</div>
            <el-table :data="transfers" size="small" stripe>
              <el-table-column prop="transfer_no" label="契约单号" width="145" />
              <el-table-column prop="sender_name" label="赠予方" width="85" />
              <el-table-column prop="receiver_name" label="受赠方" width="85" />
              <el-table-column prop="asset_summary" label="过户标的" min-width="140" />
              <el-table-column prop="created_at" label="交割时间" width="145" />
            </el-table>
          </el-col>
          <el-col :span="12">
            <div style="font-family: var(--font-serif); font-weight: 600; margin-bottom: 10px">敏感操作安全审计铁卷</div>
            <el-table :data="auditLogs" size="small" stripe>
              <el-table-column prop="action_type" label="动作" width="130" />
              <el-table-column prop="operator_name" label="操作人" width="95" />
              <el-table-column prop="target_member_name" label="涉及贵宾" width="90" />
              <el-table-column prop="reason" label="事由说明" min-width="140" />
              <el-table-column prop="created_at" label="记录时间" width="145" />
            </el-table>
          </el-col>
        </el-row>
      </el-tab-pane>
    </el-tabs>

    <!-- 后台人工绑定/变更引荐人弹窗 -->
    <el-dialog v-model="bindRefDialog" title="人工绑定 / 变更一级引荐关系" width="440px">
      <el-form label-width="105px">
        <el-form-item label="当前贵宾">
          <strong>{{ currentMember?.name }}</strong>（{{ currentMember?.memberNo }}）
        </el-form-item>
        <el-form-item label="指定引荐人">
          <el-select
            v-model="bindRefForm.referrerId"
            clearable
            filterable
            style="width: 100%"
            placeholder="选择一级引荐人（留空则设为无引荐人）"
          >
            <el-option
              v-for="m in members.filter((x) => x.id !== currentMember?.id)"
              :key="m.id"
              :label="`${m.name} (${m.memberNo})`"
              :value="m.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <div style="font-size: 12px; color: var(--ink-secondary); line-height: 1.6">
        说明：保存后将立即更新该贵宾的一级引荐人及底层族谱路径，后续该贵宾消费将按一级返点比例向新引荐人派发积分。
      </div>
      <template #footer>
        <el-button @click="bindRefDialog = false">取消</el-button>
        <el-button type="primary" @click="submitBindReferrer">确认绑定</el-button>
      </template>
    </el-dialog>

    <!-- 充值弹窗 -->
    <el-dialog v-model="rechargeDialog" title="执事案头代客储值" width="420px">
      <el-form label-width="90px">
        <el-form-item label="尊享贵宾">{{ currentMember?.name }}</el-form-item>
        <el-form-item label="储值本金"><el-input-number v-model="rechargeForm.principalAmount" :min="100" :step="1000" /></el-form-item>
        <el-form-item label="礼遇赠金"><el-input-number v-model="rechargeForm.bonusAmount" :min="0" :step="500" /></el-form-item>
        <el-form-item label="入账渠道">
          <el-select v-model="rechargeForm.paymentChannel">
            <el-option label="微信支付" value="WECHAT" />
            <el-option label="支付宝" value="ALIPAY" />
            <el-option label="尊享公户转账 / 银联POS" value="POS" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rechargeDialog = false">取消</el-button>
        <el-button type="primary" @click="submitRecharge">确认入账</el-button>
      </template>
    </el-dialog>

    <!-- 新增会员弹窗 -->
    <el-dialog v-model="newMemberDialog" title="开立会所新会员籍" width="460px">
      <el-form label-width="100px">
        <el-form-item label="贵宾尊称"><el-input v-model="newMemberForm.name" /></el-form-item>
        <el-form-item label="联系手机号"><el-input v-model="newMemberForm.phone" maxlength="11" placeholder="输入11位手机号码" /></el-form-item>
        <el-form-item label="6位支付密码"><el-input v-model="newMemberForm.payPassword" maxlength="6" /></el-form-item>
        <el-form-item label="一级引荐人">
          <el-select v-model="newMemberForm.referrerId" clearable style="width: 100%" placeholder="选择引荐该贵宾的会员">
            <el-option v-for="m in members" :key="m.id" :label="`${m.name} (${m.memberNo})`" :value="m.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="会籍等级">
          <el-select v-model="newMemberForm.level">
            <el-option label="尊享金卡 (GOLD)" value="GOLD" />
            <el-option label="黑金创始会籍 (BLACK)" value="BLACK" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="newMemberDialog = false">取消</el-button>
        <el-button type="primary" @click="submitNewMember">确认开立</el-button>
      </template>
    </el-dialog>

    <!-- 董事长特权调阅完整联系方式弹窗 -->
    <el-dialog v-model="decryptDialog" title="董事长特权调阅贵宾联系方式" width="440px">
      <div class="dietary-alert-box" style="margin-bottom: 14px">
        <div class="dietary-alert-title">
          <span>内务安全审计提醒</span>
          <span class="seal-pill">审计留痕</span>
        </div>
        <div style="font-size: 12px; margin-top: 4px">
          本次调阅操作将自动记录于《安全审计铁卷》，仅限董事长二级口令授权使用。
        </div>
      </div>
      <el-form label-width="110px">
        <el-form-item label="目标贵宾">{{ currentMember?.name }} ({{ currentMember?.memberNo }})</el-form-item>
        <el-form-item label="董事长二级口令">
          <el-input v-model="decryptForm.pwd" type="password" show-password placeholder="请输入董事长二级安全口令" />
        </el-form-item>
        <el-form-item label="调阅事由">
          <el-input v-model="decryptForm.reason" placeholder="如：重要家宴需董事长亲自致电" />
        </el-form-item>
      </el-form>
      <div v-if="decryptedRealPhone" style="padding: 12px; background: #f8f4ec; border: 1px solid #c5a059; border-radius: 4px; text-align: center">
        贵宾完整手机号码：<strong style="font-family: var(--font-num); font-size: 20px; color: var(--vermilion)">{{ decryptedRealPhone }}</strong>
      </div>
      <template #footer>
        <el-button @click="decryptDialog = false">关闭</el-button>
        <el-button type="danger" @click="submitDecrypt">核验口令并调阅</el-button>
      </template>
    </el-dialog>

    <!-- 后台人工核验后重置贵宾 6 位安全密码弹窗 -->
    <el-dialog v-model="resetPwdDialog" title="重置贵宾 6 位安全密码与解锁" width="440px">
      <div class="dietary-alert-box" style="margin-bottom: 14px">
        <div class="dietary-alert-title">
          <span>安全审计与身份核验提醒</span>
          <span class="seal-pill">审计留痕</span>
        </div>
        <div style="font-size: 12px; margin-top: 4px">
          请在现场或电话核实贵宾本人身份后再操作。重置后将同步清零输错锁定次数，并解除冻结保护状态。
        </div>
      </div>
      <el-form label-width="115px" @submit.prevent="submitResetPwd">
        <el-form-item label="目标贵宾">
          {{ currentMember?.name }}（{{ currentMember?.memberNo }}）
        </el-form-item>
        <el-form-item label="当前密码状态">
          <el-tag v-if="currentMember?.status === 'FROZEN'" type="danger" size="small">冻结保护中</el-tag>
          <el-tag v-else-if="(currentMember?.payPwdFailCount || 0) >= 5" type="warning" size="small">
            连续输错 {{ currentMember?.payPwdFailCount }} 次已锁定
          </el-tag>
          <el-tag v-else type="success" size="small">
            正常（累计错 {{ currentMember?.payPwdFailCount || 0 }} 次）
          </el-tag>
        </el-form-item>
        <el-form-item label="新 6 位安全密码">
          <el-input
            v-model="resetPwdForm.newPayPassword"
            type="password"
            maxlength="6"
            show-password
            placeholder="请输入6位纯数字新密码（如 123456）"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="resetPwdDialog = false">取消</el-button>
        <el-button type="primary" :loading="resetPwdSubmitting" @click="submitResetPwd">确认重置并解锁</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const props = defineProps<{ currentStaff?: any }>();

const activeTab = ref('members');
const searchQ = ref('');
const members = ref<any[]>([]);
const referralTree = ref<any[]>([]);
const configs = ref<any[]>([]);
const transfers = ref<any[]>([]);
const auditLogs = ref<any[]>([]);
const clientPortalUrl = ref('');

const currentMember = ref<any>(null);
const rechargeDialog = ref(false);
const rechargeForm = ref({ principalAmount: 10000, bonusAmount: 1500, paymentChannel: 'WECHAT' });

const bindRefDialog = ref(false);
const bindRefForm = ref<{ referrerId: number | null }>({ referrerId: null });

const newMemberDialog = ref(false);
const newMemberForm = ref({ name: '', phone: '', payPassword: '', referrerId: undefined as any, level: 'GOLD' });

const decryptDialog = ref(false);
const decryptForm = ref({ pwd: '', reason: '' });
const decryptedRealPhone = ref('');

const resetPwdDialog = ref(false);
const resetPwdSubmitting = ref(false);
const resetPwdForm = ref({ newPayPassword: '' });

async function loadMembers() {
  members.value = (await api.getMembers(searchQ.value)) as any;
}

async function loadAll() {
  const [m, t, c, tr, al, cs] = await Promise.all([
    api.getMembers(searchQ.value),
    api.getReferralTree(),
    api.getReferralConfigs(),
    api.getTransfers(),
    api.getAuditLogs(),
    api.getClubSettings().catch(() => null),
  ]);
  members.value = m as any;
  referralTree.value = t as any;
  configs.value = c as any;
  transfers.value = tr as any;
  auditLogs.value = al as any;
  clientPortalUrl.value = String((cs as any)?.client_portal_url || '').trim();
}

function openBindReferrer(row: any) {
  currentMember.value = row;
  bindRefForm.value.referrerId = row.referrerId || null;
  bindRefDialog.value = true;
}

async function submitBindReferrer() {
  try {
    await api.bindMemberReferrer(currentMember.value.id, {
      referrerId: bindRefForm.value.referrerId || null,
      operatorName: '后台执事',
    });
    ElMessage.success('引荐人关系绑定已更新并同步族谱');
    bindRefDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function resolveClientOrigin(): string {
  if (clientPortalUrl.value) {
    return clientPortalUrl.value.replace(/\/+$/, '');
  }
  const { protocol, hostname, port } = window.location;
  const portMap: Record<string, string> = {
    '8080': '8081',
    '8443': '8444',
    '5173': '5174',
  };
  const mappedPort = portMap[port] || port;
  return `${protocol}//${hostname}${mappedPort ? `:${mappedPort}` : ''}`;
}

function copyMemberInviteLink(row: any) {
  const link = `${resolveClientOrigin()}/?invite=${encodeURIComponent(row.memberNo)}`;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(link);
  }
  ElMessage.success(`已复制「${row.name}」的专属引荐注册链接：${link}`);
}

function openRecharge(row: any) {
  currentMember.value = row;
  rechargeDialog.value = true;
}

async function submitRecharge() {
  try {
    await api.rechargeMember(currentMember.value.id, rechargeForm.value);
    ElMessage.success('储值入账成功');
    rechargeDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function submitNewMember() {
  if (!/^\d{6}$/.test(String(newMemberForm.value.payPassword || '').trim())) {
    ElMessage.warning('请为贵宾设置6位纯数字安全支付密码');
    return;
  }
  try {
    await api.createMember(newMemberForm.value);
    ElMessage.success('新贵宾会籍已开立');
    newMemberDialog.value = false;
    newMemberForm.value = { name: '', phone: '', payPassword: '', referrerId: undefined, level: 'GOLD' };
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function openDecryptPhone(row: any) {
  currentMember.value = row;
  decryptedRealPhone.value = '';
  decryptForm.value.pwd = '';
  decryptForm.value.reason = '';
  decryptDialog.value = true;
}

function openResetPwd(row: any) {
  currentMember.value = row;
  resetPwdForm.value.newPayPassword = '';
  resetPwdDialog.value = true;
}

async function submitResetPwd() {
  const pwd = String(resetPwdForm.value.newPayPassword || '').trim();
  if (!/^\d{6}$/.test(pwd)) {
    ElMessage.warning('请输入6位纯数字新密码');
    return;
  }
  resetPwdSubmitting.value = true;
  try {
    await api.resetPayPassword(currentMember.value.id, {
      newPayPassword: pwd,
      operatorName: props.currentStaff?.name || '后台执事',
    });
    ElMessage.success(`已为「${currentMember.value.name}」重置6位安全密码并解除锁定`);
    resetPwdDialog.value = false;
    resetPwdForm.value.newPayPassword = '';
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    resetPwdSubmitting.value = false;
  }
}

async function submitDecrypt() {
  try {
    const res: any = await api.decryptMemberPhone(currentMember.value.id, {
      superDecryptPassword: decryptForm.value.pwd,
      reason: decryptForm.value.reason || '董事长特权核查',
    });
    decryptedRealPhone.value = res.realPhone;
    ElMessage.warning('已核验口令调阅完整手机号，并记入安全审计铁卷');
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleSettleCredit(row: any) {
  try {
    await ElMessageBox.confirm(`确认核销「${row.name}」挂账款项 ¥${row.creditUsed}？`, '月结清账确认');
    const res: any = await api.settleCreditTab(row.id, { operatorName: '财务主管', paymentChannel: 'BANK_TRANSFER' });
    ElMessage.success(`清账完成！共核销 ${res.settledCount} 笔，总计 ¥${res.settledAmount}`);
    await loadAll();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

async function saveConfig(row: any) {
  try {
    await api.updateReferralConfig(row.id, {
      selfRatio: row.self_ratio,
      level1Ratio: row.level1_ratio,
      pointsToRmbRate: row.points_to_rmb_rate,
      maxDeductPercent: row.max_deduct_percent,
      isActive: row.is_active === 1,
    });
    ElMessage.success('积分返点配置已保存');
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

onMounted(loadAll);
</script>
