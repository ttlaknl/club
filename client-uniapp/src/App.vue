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

      <!-- 桌面端顶部导航栏（>= 1024px 自动显示） -->
      <nav class="desktop-nav">
        <div
          class="desktop-nav-item"
          :class="{ active: activeTab === 'home' }"
          @click="navigateTo('home')"
        >
          <span class="desktop-nav-num">壹</span>
          <span>雅集</span>
        </div>
        <div
          class="desktop-nav-item"
          :class="{ active: activeTab === 'booking' }"
          @click="navigateTo('booking')"
        >
          <span class="desktop-nav-num">贰</span>
          <span>候席</span>
        </div>
        <div
          class="desktop-nav-item"
          :class="{ active: activeTab === 'vault' }"
          @click="navigateTo('vault')"
        >
          <span class="desktop-nav-num">叁</span>
          <span>私藏</span>
        </div>
        <div
          class="desktop-nav-item"
          :class="{ active: activeTab === 'profile' }"
          @click="navigateTo('profile')"
        >
          <span class="desktop-nav-num">肆</span>
          <span>吾境</span>
        </div>
      </nav>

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
      <div v-else style="display: flex; align-items: center; gap: 8px">
        <button
          class="btn-brass"
          style="padding: 5px 12px; font-size: 11px"
          @click="openAuthModal('LOGIN')"
        >
          会籍登录
        </button>
      </div>
    </div>

    <!-- 主内容视图区（首页无需登录即可浏览，预订/私藏/个人中心需登录） -->
    <div class="page-body">
      <HomeTab
        v-if="activeTab === 'home' || !currentMemberId"
        :member="currentMember"
        :overview="overviewData"
        :club-settings="clubSettings"
        :public-products="publicProducts"
        :public-categories="publicCategories"
        :public-venues="publicVenues"
        :gateway-status="gatewayPublicStatus"
        :is-logged-in="Boolean(currentMemberId)"
        @navigate="navigateTo"
        @open-qr="openDynamicQrModal"
        @open-auth="(mode: any) => openAuthModal(mode || 'LOGIN')"
        @refresh="handlePurchaseRefresh"
      />

      <BookingTab
        v-else-if="activeTab === 'booking'"
        :member="currentMember"
        :overview="overviewData"
        @refresh="loadMemberOverview"
      />

      <VaultTab
        v-else-if="activeTab === 'vault'"
        :member="currentMember"
        :overview="overviewData"
        @refresh="loadMemberOverview"
        @navigate="navigateTo"
      />

      <ProfileTab
        v-else-if="activeTab === 'profile'"
        :member="currentMember"
        :overview="overviewData"
        :campaigns="activeCampaigns"
        :club-settings="clubSettings"
        @refresh="loadMemberOverview"
        @open-qr="openDynamicQrModal"
      />
    </div>

    <!-- 底部东方雅集导航栏（始终展示，点击受限模块未登录时弹出登录引导） -->
    <div class="bottom-tabbar">
      <div class="tab-item" :class="{ active: activeTab === 'home' }" @click="navigateTo('home')">
        <span class="tab-num">壹</span>
        <span class="tab-label">雅集</span>
      </div>
      <div class="tab-item" :class="{ active: activeTab === 'booking' }" @click="navigateTo('booking')">
        <span class="tab-num">贰</span>
        <span class="tab-label">候席</span>
      </div>
      <div class="tab-item" :class="{ active: activeTab === 'vault' }" @click="navigateTo('vault')">
        <span class="tab-num">叁</span>
        <span class="tab-label">私藏</span>
      </div>
      <div class="tab-item" :class="{ active: activeTab === 'profile' }" @click="navigateTo('profile')">
        <span class="tab-num">肆</span>
        <span class="tab-label">吾境</span>
      </div>
    </div>

    <!-- 弹窗0：会籍登录 / 开通弹窗（支持 ?invite= 引荐链接自动绑定） -->
    <div v-if="showAuthModal && !currentMemberId" class="modal-mask" @click.self="closeAuthModal">
      <div class="modal-panel" style="position: relative">
        <button
          class="btn-ghost"
          style="position: absolute; top: 14px; right: 14px; padding: 3px 9px; font-size: 12px"
          @click="closeAuthModal"
        >
          ✕
        </button>

        <div style="text-align: center">
          <span class="seal-badge">{{ clubSettings.hero_badge || '私密会籍' }}</span>
          <div
            style="
              font-family: var(--font-serif);
              font-size: 20px;
              font-weight: 600;
              color: var(--ink-light);
              margin-top: 10px;
              letter-spacing: 2px;
            "
          >
            {{ clubSettings.club_full_name || '澜庭雅集 · 私密会所' }}
          </div>
          <div
            v-if="authPrompt"
            style="
              font-size: 12px;
              color: var(--brass-light);
              background: rgba(197, 160, 89, 0.1);
              border: 1px solid var(--brass-line);
              border-radius: 6px;
              padding: 8px 10px;
              margin-top: 10px;
              line-height: 1.5;
            "
          >
            {{ authPrompt }}
          </div>
          <div v-else style="font-size: 12px; color: var(--ink-secondary); margin-top: 6px; line-height: 1.6">
            请验证您的会籍身份，或凭挚友引荐链接开通专属会籍
          </div>
        </div>

        <!-- 登录 / 注册切换 -->
        <div class="sub-tabs" style="margin-top: 16px; margin-bottom: 16px">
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
            border: 1px solid var(--brass-line);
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

        <!-- 微信待绑定提示横幅 -->
        <div
          v-if="pendingWxBindToken"
          style="
            background: rgba(74, 185, 118, 0.1);
            border: 1px solid rgba(74, 185, 118, 0.36);
            border-radius: 4px;
            padding: 10px 12px;
            margin-bottom: 14px;
            font-size: 12px;
            color: #9de0b6;
          "
        >
          已核验微信身份（{{ pendingWxOpenIdMasked || '当前微信' }}），完成登录或开通会籍后将自动绑定，后续进入自动登录。
        </div>

        <!-- 会籍登录表单 -->
        <form v-if="authMode === 'LOGIN'" @submit.prevent="submitLogin">
          <div
            v-if="gatewayPublicStatus.authPolicy?.smsQuickLoginEnabled !== false"
            style="display: flex; gap: 12px; margin-bottom: 12px; font-size: 12px; align-items: center"
          >
            <span
              style="cursor: pointer; padding-bottom: 3px"
              :style="{
                color: loginMethod === 'PASSWORD' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                borderBottom: loginMethod === 'PASSWORD' ? '2px solid var(--brass)' : 'none',
              }"
              @click="loginMethod = 'PASSWORD'"
            >
              安全密码登录
            </span>
            <span
              style="cursor: pointer; padding-bottom: 3px"
              :style="{
                color: loginMethod === 'SMS' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                borderBottom: loginMethod === 'SMS' ? '2px solid var(--brass)' : 'none',
              }"
              @click="loginMethod = 'SMS'"
            >
              短信验证码一键登录
            </span>
            <span
              style="cursor: pointer; padding-bottom: 3px; margin-left: auto"
              :style="{
                color: loginMethod === 'RESET_PWD' ? 'var(--brass-light)' : 'var(--ink-muted)',
                borderBottom: loginMethod === 'RESET_PWD' ? '2px solid var(--brass)' : 'none',
              }"
              @click="loginMethod = 'RESET_PWD'"
            >
              忘记密码
            </span>
          </div>

          <div
            v-if="loginMethod === 'RESET_PWD' && gatewayPublicStatus.authPolicy?.smsQuickLoginEnabled === false"
            style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; font-size: 12px"
          >
            <span style="color: var(--brass-light)">短信验证重设 6 位安全密码</span>
            <span style="color: var(--ink-secondary); cursor: pointer" @click="loginMethod = 'PASSWORD'">
              ← 返回密码登录
            </span>
          </div>

          <div style="margin-bottom: 14px">
            <label class="field-label">
              {{ loginMethod === 'PASSWORD' ? '11位手机号码 / 会籍编号' : '11位注册手机号码' }}
            </label>
            <input
              v-model="loginForm.phone"
              class="club-input"
              autocomplete="username"
              :placeholder="loginMethod === 'PASSWORD' ? '请输入注册手机号或 VIP 会籍编号' : '请输入注册的11位手机号'"
            />
          </div>

          <div v-if="loginMethod === 'PASSWORD'" style="margin-bottom: 18px">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px">
              <label class="field-label" style="margin-bottom: 0">6位独立安全密码</label>
              <span
                style="font-size: 11px; color: var(--brass); cursor: pointer"
                @click="loginMethod = 'RESET_PWD'"
              >
                忘记密码？短信重设
              </span>
            </div>
            <input
              v-model="loginForm.payPassword"
              type="password"
              maxlength="6"
              autocomplete="current-password"
              class="club-input"
              style="letter-spacing: 6px; font-family: var(--font-num)"
              placeholder="••••••"
            />
          </div>

          <div v-else-if="loginMethod === 'SMS'" style="margin-bottom: 18px">
            <label class="field-label">6位短信验证码</label>
            <div style="display: flex; gap: 8px">
              <input
                v-model="loginForm.smsCode"
                maxlength="6"
                class="club-input"
                style="flex: 1; letter-spacing: 4px; font-family: var(--font-num)"
                placeholder="6位验证码"
              />
              <button
                type="button"
                class="btn-ghost"
                style="white-space: nowrap; padding: 0 12px; font-size: 12px"
                :disabled="smsCooldown > 0"
                @click="sendLoginSmsCode('SMS_LOGIN_CODE')"
              >
                {{ smsCooldown > 0 ? `${smsCooldown}s 后重发` : '获取验证码' }}
              </button>
            </div>
          </div>

          <template v-else>
            <div style="margin-bottom: 12px">
              <label class="field-label">6位短信验证码</label>
              <div style="display: flex; gap: 8px">
                <input
                  v-model="resetPwdForm.code"
                  maxlength="6"
                  class="club-input"
                  style="flex: 1; letter-spacing: 4px; font-family: var(--font-num)"
                  placeholder="6位验证码"
                />
                <button
                  type="button"
                  class="btn-ghost"
                  style="white-space: nowrap; padding: 0 12px; font-size: 12px"
                  :disabled="smsCooldown > 0"
                  @click="sendLoginSmsCode('SMS_RESET_PWD')"
                >
                  {{ smsCooldown > 0 ? `${smsCooldown}s 后重发` : '获取验证码' }}
                </button>
              </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px">
              <div>
                <label class="field-label">新6位安全密码</label>
                <input
                  v-model="resetPwdForm.newPassword"
                  type="password"
                  maxlength="6"
                  autocomplete="new-password"
                  class="club-input"
                  style="letter-spacing: 4px; font-family: var(--font-num)"
                  placeholder="6位纯数字"
                />
              </div>
              <div>
                <label class="field-label">确认新密码</label>
                <input
                  v-model="resetPwdForm.confirmPassword"
                  type="password"
                  maxlength="6"
                  autocomplete="new-password"
                  class="club-input"
                  style="letter-spacing: 4px; font-family: var(--font-num)"
                  placeholder="再次输入"
                />
              </div>
            </div>
          </template>

          <button
            type="submit"
            class="btn-brass"
            style="width: 100%; padding: 12px; font-size: 14px"
            :disabled="authSubmitting"
          >
            {{
              authSubmitting
                ? '正在处理中...'
                : loginMethod === 'RESET_PWD'
                ? '验证短信并重设 6 位密码'
                : pendingWxBindToken
                ? '登录并绑定微信'
                : '进入私密会所'
            }}
          </button>

          <button
            v-if="loginMethod !== 'RESET_PWD' && !pendingWxBindToken && gatewayPublicStatus.wechatMp?.enabled !== false"
            type="button"
            class="btn-ghost"
            style="width: 100%; margin-top: 10px; padding: 10px; font-size: 13px"
            :disabled="wxLoginBusy"
            @click="triggerManualWechatLogin"
          >
            {{ wxLoginBusy ? '正在连接微信授权...' : '微信一键登录 / 自动绑定' }}
          </button>
        </form>

        <!-- 开通会籍表单 -->
        <form v-else @submit.prevent="submitRegister">
          <div style="margin-bottom: 12px">
            <label class="field-label">尊姓大名 / 雅称</label>
            <input
              v-model="registerForm.name"
              class="club-input"
              autocomplete="name"
              placeholder="如：陈先生 / 林女士"
            />
          </div>
          <div style="margin-bottom: 12px">
            <label class="field-label">11位手机号码</label>
            <input
              v-model="registerForm.phone"
              maxlength="11"
              class="club-input"
              autocomplete="tel"
              placeholder="请输入11位手机号码"
            />
          </div>
          <div style="margin-bottom: 12px">
            <label class="field-label">设置6位数字安全支付密码（用于出示会员码二次验证与转赠）</label>
            <input
              v-model="registerForm.payPassword"
              type="password"
              maxlength="6"
              autocomplete="new-password"
              class="club-input"
              style="letter-spacing: 6px; font-family: var(--font-num)"
              placeholder="6位纯数字密码"
            />
          </div>
          <div v-if="!inviterInfo" style="margin-bottom: 16px">
            <label class="field-label">引荐人会籍编号（选填，如 VIP-xxxx）</label>
            <input
              v-model="registerForm.inviteCode"
              class="club-input"
              placeholder="若有挚友引荐可填写其会籍编号"
            />
          </div>
          <button
            type="submit"
            class="btn-brass"
            style="width: 100%; padding: 12px; font-size: 14px"
            :disabled="authSubmitting"
          >
            {{ authSubmitting ? '正在缔结会籍...' : '立即开通尊享会籍' }}
          </button>
        </form>

        <button
          class="btn-ghost"
          style="width: 100%; margin-top: 10px; padding: 9px; font-size: 12px"
          @click="closeAuthModal"
        >
          暂不登录，先浏览首页
        </button>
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
            ¥{{ Number(activeVerification.order_amount ?? activeVerification.amount ?? 0).toLocaleString() }}
          </div>
          <div style="font-size: 12px; color: var(--ink-secondary); margin-top: 8px; line-height: 1.5">
            消费明细：{{ formatVerifySummary(activeVerification.order_payload) }}
          </div>
        </div>

        <form @submit.prevent="confirmPaymentVerify">
          <div style="margin-top: 16px">
            <label class="field-label">请输入您本人的6位数字支付密码</label>
            <input
              v-model="verifyPayPassword"
              type="password"
              maxlength="6"
              autocomplete="off"
              class="club-input"
              style="text-align: center; font-size: 20px; letter-spacing: 10px; font-family: var(--font-num)"
              placeholder="••••••"
            />
          </div>

          <div v-if="verifyError" style="color: #e06c60; font-size: 12px; margin-top: 8px">
            {{ verifyError }}
          </div>

          <div style="display: flex; gap: 10px; margin-top: 18px">
            <button type="button" class="btn-ghost" style="flex: 1" @click="rejectPaymentVerify">拒绝扣款</button>
            <button type="submit" class="btn-brass" style="flex: 2">确认授权扣款</button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import {
  clientApi,
  getOrCreateSimWxOpenId,
  MEMBER_TOKEN_KEY,
  WX_MANUAL_LOGOUT_KEY,
} from './api';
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
const publicProducts = ref<any[]>([]);
const publicCategories = ref<any[]>([]);
const publicVenues = ref<any[]>([]);

// 登录 / 注册弹窗状态
const showAuthModal = ref(false);
const authPrompt = ref('');
const pendingAction = ref<{ type: 'tab'; tab: 'home' | 'booking' | 'vault' | 'profile' } | { type: 'qr' } | null>(null);
const authMode = ref<'LOGIN' | 'REGISTER'>('LOGIN');
const authSubmitting = ref(false);
const wxLoginBusy = ref(false);
const pendingWxBindToken = ref('');
const pendingWxOpenIdMasked = ref('');
const inviterInfo = ref<any>(null);
const gatewayPublicStatus = ref<any>({});
const loginMethod = ref<'PASSWORD' | 'SMS' | 'RESET_PWD'>('PASSWORD');
const smsCooldown = ref(0);
let smsCooldownTimer: any = null;
const loginForm = ref({
  phone: '',
  payPassword: '',
  smsCode: '',
});
const resetPwdForm = ref({
  code: '',
  newPassword: '',
  confirmPassword: '',
});
const registerForm = ref({
  name: '',
  phone: '',
  payPassword: '',
  inviteCode: '',
});

const TAB_AUTH_PROMPTS: Record<'booking' | 'vault' | 'profile', string> = {
  booking: '预约私宴席位、棋牌排期与登记候补需登录会籍后使用',
  vault: '浏览私人名茶酒窖、雪茄恒温柜与购藏消费录需登录会籍后使用',
  profile: '查看会籍余额、挚友引荐礼遇、资产转赠与个人偏好需登录会籍后使用',
};

function openAuthModal(mode: 'LOGIN' | 'REGISTER' = 'LOGIN', promptText = '') {
  authMode.value = mode;
  authPrompt.value = promptText;
  showAuthModal.value = true;
}

function closeAuthModal() {
  showAuthModal.value = false;
  authPrompt.value = '';
  pendingAction.value = null;
}

function navigateTo(tab: 'home' | 'booking' | 'vault' | 'profile') {
  if (tab === 'home') {
    activeTab.value = 'home';
    loadPublicSettingsAndCampaigns();
    return;
  }
  if (!currentMemberId.value) {
    pendingAction.value = { type: 'tab', tab };
    openAuthModal('LOGIN', TAB_AUTH_PROMPTS[tab]);
    return;
  }
  activeTab.value = tab;
}

async function applyPendingActionAfterAuth(defaultTabOnRegister?: 'profile') {
  const action = pendingAction.value;
  pendingAction.value = null;
  showAuthModal.value = false;
  authPrompt.value = '';
  if (action?.type === 'tab') {
    activeTab.value = action.tab;
  } else if (action?.type === 'qr') {
    await openDynamicQrModal();
  } else if (defaultTabOnRegister) {
    activeTab.value = defaultTabOnRegister;
  }
}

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

async function sendLoginSmsCode(purpose: 'SMS_LOGIN_CODE' | 'SMS_RESET_PWD' = 'SMS_LOGIN_CODE') {
  const phone = loginForm.value.phone.trim();
  if (!/^1\d{10}$/.test(phone)) {
    return alert('请先输入注册的11位手机号');
  }
  try {
    const res = await clientApi.sendSmsCode({ phone, purpose });
    smsCooldown.value = 60;
    if (smsCooldownTimer) clearInterval(smsCooldownTimer);
    smsCooldownTimer = setInterval(() => {
      smsCooldown.value -= 1;
      if (smsCooldown.value <= 0) clearInterval(smsCooldownTimer);
    }, 1000);
    if (res.simulatedCode) {
      if (purpose === 'SMS_RESET_PWD') {
        resetPwdForm.value.code = res.simulatedCode;
      } else {
        loginForm.value.smsCode = res.simulatedCode;
      }
      alert(`模拟模式验证码已下发（已自动填入）：${res.simulatedCode}`);
    } else {
      alert(res.message || '短信验证码已发送');
    }
  } catch (err: any) {
    alert(err.message);
  }
}

async function submitLogin() {
  if (loginMethod.value === 'RESET_PWD') {
    const phone = loginForm.value.phone.trim();
    if (!/^1\d{10}$/.test(phone)) {
      return alert('请输入注册的11位手机号码');
    }
    if (!/^\d{6}$/.test(resetPwdForm.value.code.trim())) {
      return alert('请输入6位短信验证码');
    }
    if (!/^\d{6}$/.test(resetPwdForm.value.newPassword.trim())) {
      return alert('新安全密码必须为6位纯数字');
    }
    if (resetPwdForm.value.newPassword !== resetPwdForm.value.confirmPassword) {
      return alert('两次输入的新密码不一致');
    }
    authSubmitting.value = true;
    try {
      await clientApi.resetPayPassword({
        phone,
        code: resetPwdForm.value.code.trim(),
        newPassword: resetPwdForm.value.newPassword.trim(),
      });
      alert('6位安全密码重设成功！请使用新密码登录会所');
      resetPwdForm.value = { code: '', newPassword: '', confirmPassword: '' };
      loginForm.value.payPassword = '';
      loginMethod.value = 'PASSWORD';
    } catch (err: any) {
      alert(err.message);
    } finally {
      authSubmitting.value = false;
    }
    return;
  }

  if (loginMethod.value === 'SMS') {
    if (!/^1\d{10}$/.test(loginForm.value.phone.trim())) {
      return alert('请输入11位手机号码');
    }
    if (!/^\d{6}$/.test(loginForm.value.smsCode.trim())) {
      return alert('请输入6位短信验证码');
    }
    authSubmitting.value = true;
    try {
      const res = await clientApi.smsLogin({
        phone: loginForm.value.phone.trim(),
        code: loginForm.value.smsCode.trim(),
        wxBindToken: pendingWxBindToken.value || undefined,
      });
      sessionStorage.removeItem(WX_MANUAL_LOGOUT_KEY);
      localStorage.setItem(MEMBER_TOKEN_KEY, res.token);
      currentMemberId.value = res.member.id;
      currentMember.value = res.member;
      loginForm.value.smsCode = '';
      pendingWxBindToken.value = '';
      pendingWxOpenIdMasked.value = '';
      await loadMemberOverview();
      await applyPendingActionAfterAuth();
    } catch (err: any) {
      alert(err.message);
    } finally {
      authSubmitting.value = false;
    }
    return;
  }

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
      wxBindToken: pendingWxBindToken.value || undefined,
    });
    sessionStorage.removeItem(WX_MANUAL_LOGOUT_KEY);
    localStorage.setItem(MEMBER_TOKEN_KEY, res.token);
    currentMemberId.value = res.member.id;
    currentMember.value = res.member;
    loginForm.value.payPassword = '';
    pendingWxBindToken.value = '';
    pendingWxOpenIdMasked.value = '';
    await loadMemberOverview();
    await applyPendingActionAfterAuth();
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
      wxBindToken: pendingWxBindToken.value || undefined,
    });
    sessionStorage.removeItem(WX_MANUAL_LOGOUT_KEY);
    localStorage.setItem(MEMBER_TOKEN_KEY, res.token);
    currentMemberId.value = res.member.id;
    currentMember.value = res.member;
    pendingWxBindToken.value = '';
    pendingWxOpenIdMasked.value = '';
    // 清理地址栏中的 invite 参数
    const cleanUrl = window.location.origin + window.location.pathname;
    window.history.replaceState({}, document.title, cleanUrl);
    inviterInfo.value = null;
    await loadMemberOverview();
    await applyPendingActionAfterAuth('profile');
  } catch (err: any) {
    alert(err.message);
  } finally {
    authSubmitting.value = false;
  }
}

function handleLogout() {
  sessionStorage.setItem(WX_MANUAL_LOGOUT_KEY, '1');
  localStorage.removeItem(MEMBER_TOKEN_KEY);
  pendingWxBindToken.value = '';
  pendingWxOpenIdMasked.value = '';
  currentMemberId.value = 0;
  currentMember.value = {};
  overviewData.value = {
    custodies: [],
    custodyLogs: [],
    cigars: [],
    cigarCareLogs: [],
    tastingNotes: [],
    bookings: [],
    purchaseHistory: [],
    walletLogs: [],
    transfers: [],
  };
  activeVerification.value = null;
  showQrModal.value = false;
  pendingAction.value = null;
  activeTab.value = 'home';
}

function isWechatBrowser(): boolean {
  return /micromessenger/i.test(navigator.userAgent || '');
}

function buildCleanWechatRedirectUri(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  return url.toString();
}

async function handleWechatOAuthCallback(): Promise<boolean> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state') || '';
  if (!code || (!state.startsWith('LANTING_WX') && state !== '')) {
    return false;
  }

  // 移除一次性 code 参数避免刷新重复提交
  const cleanUrl = buildCleanWechatRedirectUri();
  window.history.replaceState({}, document.title, cleanUrl);

  try {
    if (currentMemberId.value && state === 'LANTING_WX_BIND') {
      const res = await clientApi.bindWechat(currentMemberId.value, { code });
      currentMember.value = res.member;
      await loadMemberOverview();
      alert('微信账号绑定成功，后续访问将自动登录');
      return true;
    }

    const res = await clientApi.wechatLogin({ code });
    if (res.bound) {
      sessionStorage.removeItem(WX_MANUAL_LOGOUT_KEY);
      localStorage.setItem(MEMBER_TOKEN_KEY, res.token);
      currentMemberId.value = res.member.id;
      currentMember.value = res.member;
      await loadMemberOverview();
      return true;
    } else if (res.wxBindToken) {
      pendingWxBindToken.value = res.wxBindToken;
      pendingWxOpenIdMasked.value = res.wxOpenIdMasked || '';
      authPrompt.value = '请完成会籍登录或注册，即可自动绑定您的微信账号';
      showAuthModal.value = true;
    }
  } catch (err: any) {
    alert(err.message);
  }
  return false;
}

async function attemptWechatAutoLogin(forceManual = false) {
  if (currentMemberId.value) return;
  if (!forceManual && sessionStorage.getItem(WX_MANUAL_LOGOUT_KEY) === '1') return;

  try {
    const redirectUri = buildCleanWechatRedirectUri();
    const status = await clientApi.getWechatAuthUrl(redirectUri, 'LANTING_WX_AUTH');
    if (!status?.enabled) {
      if (forceManual) alert('微信公众号绑定与自动登录通道尚未开启');
      return;
    }
    if (!forceManual && status.autoLoginEnabled === false) return;

    if (status.ready && status.authUrl) {
      if (isWechatBrowser() || forceManual) {
        sessionStorage.removeItem(WX_MANUAL_LOGOUT_KEY);
        window.location.href = status.authUrl;
      }
      return;
    }

    // SIMULATED 模式：凭本机微信 OpenID 尝试无感自动登录
    const res = await clientApi.wechatLogin({ wxOpenId: getOrCreateSimWxOpenId() });
    if (res.bound) {
      sessionStorage.removeItem(WX_MANUAL_LOGOUT_KEY);
      localStorage.setItem(MEMBER_TOKEN_KEY, res.token);
      currentMemberId.value = res.member.id;
      currentMember.value = res.member;
      await loadMemberOverview();
      if (showAuthModal.value) {
        await applyPendingActionAfterAuth();
      }
    } else if (forceManual && res.wxBindToken) {
      pendingWxBindToken.value = res.wxBindToken;
      pendingWxOpenIdMasked.value = res.wxOpenIdMasked || '';
      authPrompt.value = '当前微信尚未关联会籍，请验证手机号与安全密码后自动完成绑定';
    }
  } catch (err: any) {
    if (forceManual) alert(err.message);
  }
}

async function triggerManualWechatLogin() {
  wxLoginBusy.value = true;
  try {
    sessionStorage.removeItem(WX_MANUAL_LOGOUT_KEY);
    await attemptWechatAutoLogin(true);
  } finally {
    wxLoginBusy.value = false;
  }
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
        openAuthModal('REGISTER', `您正在通过 ${ref.name}（${ref.memberNo}）的专属引荐链接开通会籍`);
      }
    }
  } catch {
    // 忽略无效的引荐码
  }
}

async function openDynamicQrModal() {
  if (!currentMemberId.value) {
    pendingAction.value = { type: 'qr' };
    openAuthModal('LOGIN', '出示专属动态会员码需先登录会籍账号');
    return;
  }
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

function formatVerifySummary(payload: any): string {
  try {
    const obj = typeof payload === 'string' ? JSON.parse(payload) : payload;
    const list = (obj?.items || [])
      .map((i: any) => `${i.productName || i.name || '消费项'} ×${i.quantity}`)
      .join('、');
    return list || '会所消费结算';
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

function getTomorrowDateStr(): string {
  const dt = new Date(Date.now() + 86400000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function loadPublicSettingsAndCampaigns() {
  try {
    const [settings, campaigns, products, categories, avail, gwStatus] = await Promise.all([
      clientApi.getClubSettings(),
      clientApi.getCampaigns(),
      clientApi.getProducts().catch(() => []),
      clientApi.getProductCategories().catch(() => []),
      clientApi.getAvailability(getTomorrowDateStr()).catch(() => null),
      clientApi.getGatewayPublicStatus().catch(() => null),
    ]);
    if (gwStatus) {
      gatewayPublicStatus.value = gwStatus;
      if (gwStatus.authPolicy?.passwordLoginEnabled === false && gwStatus.authPolicy?.smsQuickLoginEnabled !== false) {
        loginMethod.value = 'SMS';
      }
    }
    if (settings && settings.club_name) {
      clubSettings.value = settings;
      document.title = `${settings.club_name} · 私密会所`;
    }
    activeCampaigns.value = campaigns || [];
    publicProducts.value = products || [];
    publicCategories.value = categories || [];
    if (avail) {
      publicVenues.value = avail.venues || avail.allVenues || [];
    }
  } catch {
    // ignore
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') {
    loadPublicSettingsAndCampaigns();
  }
}

async function handlePurchaseRefresh() {
  await Promise.all([loadPublicSettingsAndCampaigns(), loadMemberOverview()]);
}

onMounted(async () => {
  await loadPublicSettingsAndCampaigns();
  document.addEventListener('visibilitychange', handleVisibilityChange);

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

  await handleWechatOAuthCallback();

  if (!currentMemberId.value) {
    await attemptWechatAutoLogin(false);
  }

  await checkInviteUrlParam();

  pollVerifyTimer = setInterval(pollPendingVerifications, 2500);
});

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  if (qrTimer) clearInterval(qrTimer);
  if (pollVerifyTimer) clearInterval(pollVerifyTimer);
});
</script>
