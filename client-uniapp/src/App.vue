<template>
  <div class="mobile-shell">
    <!-- 顶部东方私宅门楣 -->
    <div class="top-header">
      <div class="brand-mark">
        <div
          class="brand-seal"
          :style="clubSettings.logo_url ? 'padding:0;overflow:hidden;border:none' : ''"
        >
          <img
            v-if="clubSettings.logo_url"
            :src="clubSettings.logo_url"
            style="width: 100%; height: 100%; object-fit: cover"
          />
          <span v-else>{{ clubSettings.logo_text || '瀾' }}</span>
        </div>
        <div>
          <div class="brand-title">{{ clubSettings.club_name || '瀾庭' }}</div>
          <div class="brand-sub">{{ clubSettings.club_subtitle || 'PRIVATE CLUB' }}</div>
        </div>
      </div>

      <div v-if="currentMemberId && currentMember?.id" style="display: flex; align-items: center; gap: 10px">
        <span style="font-family: var(--font-serif); font-size: 12px; color: var(--brass-light)">
          {{ currentMember.name }} {{ currentMember.dietaryPreferences?.honorific || '阁下' }}
        </span>
        <button
          class="btn-ghost"
          style="padding: 4px 10px; font-size: 11px"
          @click="handleLogout"
        >
          退出
        </button>
      </div>
    </div>

    <!-- 未登录态：会员登录 / 尊享注册（支持 ?invite= 引荐链接自动绑定） -->
    <div v-if="!currentMemberId" class="page-body" style="padding-top: 26px">
      <div class="heirloom-card" style="padding: 26px 22px">
        <div style="text-align: center">
          <span class="seal-badge">{{ clubSettings.hero_badge || '私密会籍' }}</span>
          <div
            style="
              font-family: var(--font-serif);
              font-size: 22px;
              font-weight: 600;
              color: var(--ink-light);
              margin-top: 12px;
              letter-spacing: 2px;
            "
          >
            {{ clubSettings.club_full_name || '澜庭雅集 · 私密会所' }}
          </div>
          <div style="font-size: 12px; color: var(--ink-secondary); margin-top: 6px; line-height: 1.6">
            请验证您的会籍身份，或凭挚友引荐链接开通专属会籍
          </div>
        </div>

        <!-- 登录 / 注册切换 -->
        <div class="sub-tabs" style="margin-top: 20px; margin-bottom: 18px">
          <div
            class="sub-tab"
            :class="{ active: authMode === 'LOGIN' }"
            @click="authMode = 'LOGIN'"
          >
            会籍登录
          </div>
          <div
            class="sub-tab"
            :class="{ active: authMode === 'REGISTER' }"
            @click="authMode = 'REGISTER'"
          >
            开通会籍
          </div>
        </div>

        <!-- 引荐人识别横幅 -->
        <div
          v-if="authMode === 'REGISTER' && inviterInfo"
          style="
            background: rgba(197, 160, 89, 0.1);
            border: 1px solid var(--border-brass);
            border-radius: 4px;
            padding: 12px 14px;
            margin-bottom: 16px;
          "
        >
          <div style="font-size: 11px; color: var(--ink-secondary)">尊享挚友引荐礼遇</div>
          <div style="font-family: var(--font-serif); font-size: 15px; font-weight: 600; color: var(--brass-light); margin-top: 4px">
            引荐人：{{ inviterInfo.name }}（{{ inviterInfo.memberNo }}）
          </div>
        </div>

        <!-- 会籍登录表单 -->
        <div v-if="authMode === 'LOGIN'">
          <div style="margin-bottom: 14px">
            <label class="field-label">11位手机号码 / 会籍编号</label>
            <input
              v-model="loginForm.phone"
              class="club-input"
              placeholder="请输入注册手机号或 VIP 会籍编号"
            />
          </div>
          <div style="margin-bottom: 20px">
            <label class="field-label">6位独立安全密码</label>
            <input
              v-model="loginForm.payPassword"
              type="password"
              maxlength="6"
              class="club-input"
              style="letter-spacing: 6px; font-family: var(--font-num)"
              placeholder="••••••"
              @keyup.enter="submitLogin"
            />
          </div>
          <button
            class="btn-brass"
            style="width: 100%; padding: 13px; font-size: 14px"
            :disabled="authSubmitting"
            @click="submitLogin"
          >
            {{ authSubmitting ? '正在核验会籍...' : '进入私密会所' }}
          </button>
        </div>

        <!-- 开通会籍表单 -->
        <div v-else>
          <div style="margin-bottom: 12px">
            <label class="field-label">尊姓大名 / 雅称</label>
            <input
              v-model="registerForm.name"
              class="club-input"
              placeholder="如：陈先生 / 林女士"
            />
          </div>
          <div style="margin-bottom: 12px">
            <label class="field-label">11位手机号码</label>
            <input
              v-model="registerForm.phone"
              maxlength="11"
              class="club-input"
              placeholder="请输入11位手机号码"
            />
          </div>
          <div style="margin-bottom: 12px">
            <label class="field-label">设置6位数字安全支付密码（用于出示会员码二次验证与转赠）</label>
            <input
              v-model="registerForm.payPassword"
              type="password"
              maxlength="6"
              class="club-input"
              style="letter-spacing: 6px; font-family: var(--font-num)"
              placeholder="6位纯数字密码"
            />
          </div>
          <div v-if="!inviterInfo" style="margin-bottom: 18px">
            <label class="field-label">引荐人会籍编号（选填，如 VIP-xxxx）</label>
            <input
              v-model="registerForm.inviteCode"
              class="club-input"
              placeholder="若有挚友引荐可填写其会籍编号"
            />
          </div>
          <button
            class="btn-brass"
            style="width: 100%; padding: 13px; font-size: 14px"
            :disabled="authSubmitting"
            @click="submitRegister"
          >
            {{ authSubmitting ? '正在缔结会籍...' : '立即开通尊享会籍' }}
          </button>
        </div>
      </div>

      <div
        style="
          text-align: center;
          margin-top: 20px;
          font-size: 11px;
          color: var(--ink-muted);
          line-height: 1.8;
        "
      >
        <div>营业时间：{{ clubSettings.open_hours || '11:00 - 23:30' }}</div>
        <div v-if="clubSettings.club_address">{{ clubSettings.club_address }}</div>
      </div>
    </div>

    <!-- 已登录主内容视图区 -->
    <div v-else class="page-body">
      <HomeTab
        v-if="activeTab === 'home'"
        :member="currentMember"
        :overview="overviewData"
        :club-settings="clubSettings"
        @navigate="(t: any) => (activeTab = t)"
        @open-qr="openDynamicQrModal"
      />

      <BookingTab
        v-if="activeTab === 'booking'"
        :member="currentMember"
        :overview="overviewData"
        @refresh="loadMemberOverview"
      />

      <VaultTab
        v-if="activeTab === 'vault'"
        :member="currentMember"
        :overview="overviewData"
        @refresh="loadMemberOverview"
        @navigate="(t: any) => (activeTab = t)"
      />

      <ProfileTab
        v-if="activeTab === 'profile'"
        :member="currentMember"
        :overview="overviewData"
        :campaigns="activeCampaigns"
        @refresh="loadMemberOverview"
        @open-qr="openDynamicQrModal"
      />
    </div>

    <!-- 底部东方雅集导航栏（仅登录后展示） -->
    <div v-if="currentMemberId" class="bottom-tabbar">
      <div class="tab-item" :class="{ active: activeTab === 'home' }" @click="activeTab = 'home'">
        <span class="tab-num">壹</span>
        <span class="tab-label">雅集</span>
      </div>
      <div class="tab-item" :class="{ active: activeTab === 'booking' }" @click="activeTab = 'booking'">
        <span class="tab-num">贰</span>
        <span class="tab-label">候席</span>
      </div>
      <div class="tab-item" :class="{ active: activeTab === 'vault' }" @click="activeTab = 'vault'">
        <span class="tab-num">叁</span>
        <span class="tab-label">私藏</span>
      </div>
      <div class="tab-item" :class="{ active: activeTab === 'profile' }" @click="activeTab = 'profile'">
        <span class="tab-num">肆</span>
        <span class="tab-label">吾境</span>
      </div>
    </div>

    <!-- 弹窗1：60秒动态会员码（防截屏、一码一用） -->
    <div v-if="showQrModal" class="modal-mask" @click.self="closeQrModal">
      <div class="modal-panel" style="text-align: center">
        <div style="font-family: var(--font-num); font-size: 10px; letter-spacing: 3px; color: var(--brass)">
          DYNAMIC MEMBER CREDENTIAL
        </div>
        <div
          style="
            font-family: var(--font-serif);
            font-size: 18px;
            color: var(--ink-light);
            font-weight: 600;
            margin-top: 4px;
            letter-spacing: 2px;
          "
        >
          {{ currentMember.name }} · 专属动态会员码
        </div>
        <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 6px">
          向执事出示扫码后，需您本人输入6位支付密码完成核验
        </div>

        <div
          style="
            background: var(--parchment);
            padding: 16px;
            border-radius: 6px;
            display: inline-block;
            margin-top: 16px;
            border: 1px solid var(--brass);
          "
        >
          <img
            v-if="dynamicQr.qrDataUrl"
            :src="dynamicQr.qrDataUrl"
            alt="Dynamic QR"
            style="width: 200px; height: 200px; display: block"
          />
        </div>

        <div style="margin-top: 12px; font-size: 12px; color: var(--ink-secondary)">
          有效倒计时：<strong style="font-family: var(--font-num); color: var(--brass-light)">{{ qrCountdown }}s</strong>
          （防截屏保护 · 60秒自动刷新）
        </div>

        <div
          style="
            margin-top: 10px;
            background: #110f0c;
            padding: 8px 10px;
            border-radius: 4px;
            font-size: 11px;
            color: var(--ink-muted);
            word-break: break-all;
            font-family: monospace;
          "
        >
          {{ dynamicQr.token }}
        </div>

        <div style="display: flex; gap: 10px; margin-top: 16px">
          <button class="btn-ghost" style="flex: 1" @click="refreshDynamicQr">立即刷新</button>
          <button class="btn-brass" style="flex: 1" @click="closeQrModal">关闭</button>
        </div>
      </div>
    </div>

    <!-- 弹窗2：收银台扫码后自动触发的【会员本人二次密码验证】弹窗 -->
    <div v-if="activeVerification" class="modal-mask">
      <div class="modal-panel">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span class="seal-badge">二次安全验证</span>
          <span style="font-family: var(--font-num); font-size: 11px; color: var(--ink-secondary)">
            单号 {{ activeVerification.verify_no }}
          </span>
        </div>

        <div
          style="
            font-family: var(--font-serif);
            font-size: 18px;
            font-weight: 600;
            margin-top: 12px;
            color: var(--ink-light);
            letter-spacing: 1px;
          "
        >
          会所消费扣款授权确认
        </div>

        <div
          style="
            background: #110f0c;
            border: 1px solid var(--border-subtle);
            border-radius: 4px;
            padding: 14px;
            margin-top: 14px;
          "
        >
          <div style="font-size: 11px; color: var(--ink-secondary)">本次授权扣款总额</div>
          <div
            style="
              font-family: var(--font-num);
              font-size: 28px;
              font-weight: 600;
              color: var(--brass-light);
              margin-top: 4px;
            "
          >
            ¥{{ activeVerification.amount.toLocaleString() }}
          </div>
          <div style="font-size: 12px; color: var(--ink-secondary); margin-top: 8px; line-height: 1.5">
            消费明细：{{ formatVerifySummary(activeVerification.order_payload) }}
          </div>
        </div>

        <div style="margin-top: 16px">
          <label class="field-label">请输入您本人的6位数字支付密码</label>
          <input
            v-model="verifyPayPassword"
            type="password"
            maxlength="6"
            class="club-input"
            style="text-align: center; font-size: 20px; letter-spacing: 10px; font-family: var(--font-num)"
            placeholder="••••••"
          />
        </div>

        <div v-if="verifyError" style="color: #e06c60; font-size: 12px; margin-top: 8px">
          {{ verifyError }}
        </div>

        <div style="display: flex; gap: 10px; margin-top: 18px">
          <button class="btn-ghost" style="flex: 1" @click="rejectPaymentVerify">拒绝扣款</button>
          <button class="btn-brass" style="flex: 2" @click="confirmPaymentVerify">确认授权扣款</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { clientApi, MEMBER_TOKEN_KEY } from './api';
import HomeTab from './components/HomeTab.vue';
import BookingTab from './components/BookingTab.vue';
import VaultTab from './components/VaultTab.vue';
import ProfileTab from './components/ProfileTab.vue';

const activeTab = ref<'home' | 'booking' | 'vault' | 'profile'>('home');
const currentMemberId = ref<number>(0);
const currentMember = ref<any>({});
const overviewData = ref<any>({
  custodies: [],
  custodyLogs: [],
  cigars: [],
  cigarCareLogs: [],
  tastingNotes: [],
  bookings: [],
  purchaseHistory: [],
  walletLogs: [],
  transfers: [],
});

const clubSettings = ref<any>({
  club_name: '瀾庭',
  club_full_name: '澜庭雅集 · 私密会所',
  club_subtitle: 'PRIVATE CLUB',
  logo_text: '瀾',
  logo_url: '',
});
const activeCampaigns = ref<any[]>([]);

// 登录 / 注册状态
const authMode = ref<'LOGIN' | 'REGISTER'>('LOGIN');
const authSubmitting = ref(false);
const inviterInfo = ref<any>(null);
const loginForm = ref({
  phone: '',
  payPassword: '',
});
const registerForm = ref({
  name: '',
  phone: '',
  payPassword: '',
  inviteCode: '',
});

// 动态会员码状态
const showQrModal = ref(false);
const dynamicQr = ref<{ token: string; qrDataUrl: string; expireAt: string }>({
  token: '',
  qrDataUrl: '',
  expireAt: '',
});
const qrCountdown = ref(60);
let qrTimer: any = null;
let pollVerifyTimer: any = null;

// 待二次验证账单状态
const activeVerification = ref<any>(null);
const verifyPayPassword = ref('');
const verifyError = ref('');

async function loadMemberOverview() {
  if (!currentMemberId.value) return;
  try {
    const res = await clientApi.getOverview(currentMemberId.value);
    currentMember.value = res.member;
    overviewData.value = res;
  } catch (err: any) {
    // 若登录凭证失效则回退到登录页
    if (String(err.message || '').includes('登录') || String(err.message || '').includes('不存在')) {
      handleLogout();
    }
  }
}

async function submitLogin() {
  if (!loginForm.value.phone.trim()) {
    return alert('请输入11位手机号或会籍编号');
  }
  if (!/^\d{6}$/.test(loginForm.value.payPassword.trim())) {
    return alert('请输入6位纯数字安全密码');
  }
  authSubmitting.value = true;
  try {
    const res = await clientApi.login({
      phone: loginForm.value.phone.trim(),
      payPassword: loginForm.value.payPassword.trim(),
    });
    localStorage.setItem(MEMBER_TOKEN_KEY, res.token);
    currentMemberId.value = res.member.id;
    currentMember.value = res.member;
    loginForm.value.payPassword = '';
    await loadMemberOverview();
  } catch (err: any) {
    alert(err.message);
  } finally {
    authSubmitting.value = false;
  }
}

async function submitRegister() {
  if (!registerForm.value.name.trim() || !/^1[3-9]\d{9}$/.test(registerForm.value.phone.trim())) {
    return alert('请填写您的尊姓大名与合法的11位手机号码');
  }
  if (!/^\d{6}$/.test(registerForm.value.payPassword.trim())) {
    return alert('请设置6位纯数字安全支付密码');
  }
  authSubmitting.value = true;
  try {
    const res = await clientApi.registerMember({
      name: registerForm.value.name.trim(),
      phone: registerForm.value.phone.trim(),
      payPassword: registerForm.value.payPassword.trim(),
      referrerId: inviterInfo.value?.id || undefined,
      inviteCode: inviterInfo.value?.memberNo || registerForm.value.inviteCode.trim() || undefined,
    });
    localStorage.setItem(MEMBER_TOKEN_KEY, res.token);
    currentMemberId.value = res.member.id;
    currentMember.value = res.member;
    // 清理地址栏中的 invite 参数
    const cleanUrl = window.location.origin + window.location.pathname;
    window.history.replaceState({}, document.title, cleanUrl);
    inviterInfo.value = null;
    await loadMemberOverview();
    activeTab.value = 'profile';
  } catch (err: any) {
    alert(err.message);
  } finally {
    authSubmitting.value = false;
  }
}

function handleLogout() {
  localStorage.removeItem(MEMBER_TOKEN_KEY);
  currentMemberId.value = 0;
  currentMember.value = {};
  activeVerification.value = null;
  showQrModal.value = false;
}

async function checkInviteUrlParam() {
  const params = new URLSearchParams(window.location.search);
  const inviteCode = params.get('invite');
  if (!inviteCode) return;
  try {
    const ref = await clientApi.getInviterByCode(inviteCode);
    if (ref && ref.id) {
      inviterInfo.value = ref;
      registerForm.value.inviteCode = ref.memberNo;
      if (!currentMemberId.value) {
        authMode.value = 'REGISTER';
      }
    }
  } catch {
    // 忽略无效的引荐码
  }
}

async function openDynamicQrModal() {
  if (!currentMemberId.value) return;
  showQrModal.value = true;
  await refreshDynamicQr();
}

async function refreshDynamicQr() {
  if (!currentMemberId.value) return;
  const res = await clientApi.issueDynamicCode(currentMemberId.value);
  dynamicQr.value = res;
  qrCountdown.value = 60;
  if (qrTimer) clearInterval(qrTimer);
  qrTimer = setInterval(() => {
    qrCountdown.value -= 1;
    if (qrCountdown.value <= 0) {
      refreshDynamicQr();
    }
  }, 1000);
}

function closeQrModal() {
  showQrModal.value = false;
  if (qrTimer) clearInterval(qrTimer);
}

async function pollPendingVerifications() {
  if (!currentMemberId.value) return;
  try {
    const list = await clientApi.getPendingVerifications(currentMemberId.value);
    if (list && list.length > 0) {
      if (!activeVerification.value || activeVerification.value.id !== list[0].id) {
        activeVerification.value = list[0];
        verifyPayPassword.value = '';
        verifyError.value = '';
        showQrModal.value = false;
      }
    } else {
      activeVerification.value = null;
    }
  } catch {
    // ignore polling errors
  }
}

function formatVerifySummary(jsonStr: string): string {
  try {
    const obj = JSON.parse(jsonStr);
    return (obj.items || []).map((i: any) => `${i.productName || '消费项'} ×${i.quantity}`).join('、');
  } catch {
    return '会所消费结算';
  }
}

async function confirmPaymentVerify() {
  if (!activeVerification.value || !currentMemberId.value) return;
  verifyError.value = '';
  try {
    await clientApi.confirmPayment(currentMemberId.value, {
      verificationId: activeVerification.value.id,
      payPassword: verifyPayPassword.value,
    });
    activeVerification.value = null;
    await loadMemberOverview();
    alert('支付验证成功，已完成扣款并自动核算引荐礼遇分');
  } catch (err: any) {
    verifyError.value = err.message;
  }
}

async function rejectPaymentVerify() {
  if (!activeVerification.value || !currentMemberId.value) return;
  await clientApi.cancelPayment(currentMemberId.value, {
    verificationId: activeVerification.value.id,
  });
  activeVerification.value = null;
}

async function loadPublicSettingsAndCampaigns() {
  try {
    const [settings, campaigns] = await Promise.all([
      clientApi.getClubSettings(),
      clientApi.getCampaigns(),
    ]);
    if (settings && settings.club_name) {
      clubSettings.value = settings;
      document.title = `${settings.club_name} · 私密会所`;
    }
    activeCampaigns.value = campaigns || [];
  } catch {
    // ignore
  }
}

onMounted(async () => {
  await loadPublicSettingsAndCampaigns();
  await checkInviteUrlParam();

  const savedToken = localStorage.getItem(MEMBER_TOKEN_KEY);
  if (savedToken) {
    try {
      const me = await clientApi.getMe();
      if (me && me.id) {
        currentMemberId.value = me.id;
        currentMember.value = me;
        await loadMemberOverview();
      }
    } catch {
      localStorage.removeItem(MEMBER_TOKEN_KEY);
    }
  }

  pollVerifyTimer = setInterval(pollPendingVerifications, 2500);
});

onUnmounted(() => {
  if (qrTimer) clearInterval(qrTimer);
  if (pollVerifyTimer) clearInterval(pollVerifyTimer);
});
</script>
