<template>
  <!-- 员工/多角色登录页（东方隐奢门楣） -->
  <div v-if="!staff" class="login-wrap">
    <div class="login-card">
      <div style="text-align: center; margin-bottom: 24px">
        <div
          class="brand-emblem"
          style="margin: 0 auto 14px; width: 44px; height: 44px; font-size: 20px"
        >
          <img
            v-if="clubSettings.logo_url"
            :src="clubSettings.logo_url"
            style="width: 100%; height: 100%; object-fit: cover"
          />
          <span v-else>{{ clubSettings.logo_text || '瀾' }}</span>
        </div>
        <div style="font-family: var(--font-serif); font-size: 18px; color: #f5efe4; letter-spacing: 2px">
          {{ clubSettings.club_full_name || '澜庭雅集 · 执事内务总控台' }}
        </div>
        <div style="font-family: var(--font-num); font-size: 10px; color: #9c8f7a; letter-spacing: 2px; margin-top: 5px">
          {{ clubSettings.club_subtitle || 'ORIENTAL PRIVATE MANOR ADMINISTRATION' }}
        </div>
      </div>

      <div class="login-form">
        <div class="login-field">
          <label class="login-field-label">登录账号</label>
          <el-input
            v-model="loginForm.username"
            name="club_admin_user"
            autocomplete="off"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="next"
            placeholder="请输入管理后台账号"
            clearable
            @keydown.enter.prevent="focusPasswordInput"
          />
        </div>
        <div class="login-field">
          <label class="login-field-label">安全密令</label>
          <el-input
            ref="passwordInputRef"
            v-model="loginForm.password"
            name="club_admin_pass"
            type="password"
            autocomplete="off"
            enterkeyhint="done"
            show-password
            placeholder="请输入登录密令"
            @keydown.enter.prevent="handleLogin"
          />
        </div>
        <el-button
          native-type="button"
          type="primary"
          style="width: 100%; height: 42px; margin-top: 10px; font-weight: 600; letter-spacing: 2px"
          :loading="loggingIn"
          @click="handleLogin"
        >
          验证令牌并进入内务台
        </el-button>
      </div>
    </div>
  </div>

  <!-- 手机收银直达模式：直接进入真实手机收银界面（全屏免侧栏） -->
  <div v-else-if="activeMenu === 'mobile_pos' && hasPerm('mobile_pos')">
    <MobilePosView
      :staff="staff"
      :club-settings="clubSettings"
      :can-return-admin="canReturnAdmin"
      @back-admin="exitMobilePos"
      @open-password="pwdDialogVisible = true"
      @logout="handleLogout"
    />
  </div>

  <!-- 主控台骨架 -->
  <div v-else class="club-layout">
    <!-- 左侧乌木烫金导航（桌面端常驻） -->
    <aside class="club-sidebar">
      <div class="brand-box">
        <div class="brand-emblem">
          <img
            v-if="clubSettings.logo_url"
            :src="clubSettings.logo_url"
            alt="logo"
          />
          <span v-else>{{ clubSettings.logo_text || '瀾' }}</span>
        </div>
        <div style="min-width: 0; flex: 1">
          <div class="brand-title">{{ clubSettings.club_name || '瀾庭' }} · 内务</div>
          <span class="brand-sub">{{ clubSettings.club_subtitle || 'PRIVATE MANOR' }}</span>
        </div>
      </div>

      <nav class="nav-list">
        <div
          v-for="item in visibleMenuItems"
          :key="item.key"
          class="nav-item"
          :class="{ active: activeMenu === item.key }"
          @click="selectMenu(item.key)"
        >
          <div>
            <span class="nav-num">{{ item.num }}</span>
            <span>{{ item.label }}</span>
          </div>
          <span class="nav-sub">{{ item.en }}</span>
        </div>
      </nav>

      <div class="sidebar-footer">
        <div>当前登录：{{ staff.name }}</div>
        <div>所属岗位：{{ staff.roleName }}</div>
        <div>私宴一席 · 茗战两局 · 恒温窖藏</div>
      </div>
    </aside>

    <!-- 移动端抽屉导航 -->
    <el-drawer
      v-model="mobileNavOpen"
      direction="ltr"
      size="250px"
      :with-header="false"
      class="mobile-nav-drawer"
    >
      <aside class="club-sidebar">
        <div class="brand-box">
          <div class="brand-emblem">
            <img
              v-if="clubSettings.logo_url"
              :src="clubSettings.logo_url"
              alt="logo"
            />
            <span v-else>{{ clubSettings.logo_text || '瀾' }}</span>
          </div>
          <div style="min-width: 0; flex: 1">
            <div class="brand-title">{{ clubSettings.club_name || '瀾庭' }} · 内务</div>
            <span class="brand-sub">{{ clubSettings.club_subtitle || 'PRIVATE MANOR' }}</span>
          </div>
        </div>

        <nav class="nav-list">
          <div
            v-for="item in visibleMenuItems"
            :key="item.key"
            class="nav-item"
            :class="{ active: activeMenu === item.key }"
            @click="selectMenu(item.key)"
          >
            <div>
              <span class="nav-num">{{ item.num }}</span>
              <span>{{ item.label }}</span>
            </div>
            <span class="nav-sub">{{ item.en }}</span>
          </div>
        </nav>

        <div class="sidebar-footer">
          <div>当前登录：{{ staff.name }}</div>
          <div>所属岗位：{{ staff.roleName }}</div>
          <div style="margin-top: 8px; display: flex; gap: 6px">
            <el-button size="small" plain @click="mobileNavOpen = false; pwdDialogVisible = true">修改密码</el-button>
            <el-button size="small" type="danger" plain @click="mobileNavOpen = false; handleLogout()">退出</el-button>
          </div>
        </div>
      </aside>
    </el-drawer>

    <!-- 右侧宣纸主工作区 -->
    <section class="club-main">
      <header class="club-topbar">
        <div class="topbar-title">
          <button
            type="button"
            class="mobile-menu-btn"
            aria-label="打开导航菜单"
            @click="mobileNavOpen = true"
          >
            ☰
          </button>
          <h2>{{ currentMenuObj?.title }}</h2>
          <span>{{ currentMenuObj?.subtitle }}</span>
        </div>

        <div class="topbar-right">
          <div class="staff-badge">
            <span>{{ staff.name }}</span>
            <span style="margin: 0 6px; opacity: 0.4">|</span>
            <span style="color: var(--brass)">{{ staff.roleName }}</span>
          </div>
          <el-button size="small" plain @click="pwdDialogVisible = true">修改密码</el-button>
          <el-button size="small" type="danger" plain @click="handleLogout">退出登录</el-button>
        </div>
      </header>

      <main class="club-content">
        <DashboardView v-if="activeMenu === 'dashboard' && hasPerm('dashboard')" />
        <BookingView v-else-if="activeMenu === 'bookings' && hasPerm('bookings')" />
        <PosView v-else-if="activeMenu === 'pos' && hasPerm('pos')" />
        <CustodyView v-else-if="activeMenu === 'custody' && hasPerm('custody')" />
        <MembersReferralView
          v-else-if="activeMenu === 'members' && hasPerm('members')"
          :current-staff="staff"
        />
        <CampaignsView v-else-if="activeMenu === 'campaigns' && hasPerm('campaigns')" />
        <InventoryView v-else-if="activeMenu === 'inventory' && hasPerm('inventory')" />
        <SettingsRbacView
          v-else-if="activeMenu === 'settings' && hasPerm('settings')"
          :club-settings="clubSettings"
          @refresh-settings="loadClubSettings"
          @refresh-roles="refreshCurrentStaffProfile"
        />
      </main>
    </section>
  </div>

  <!-- 员工修改本人登录密码弹窗（全局复用） -->
  <el-dialog v-if="staff" v-model="pwdDialogVisible" title="修改本人登录密码" width="420px">
    <el-form label-width="100px">
      <el-form-item label="当前密码">
        <el-input v-model="pwdForm.oldPassword" type="password" show-password placeholder="请输入当前登录密码" />
      </el-form-item>
      <el-form-item label="新登录密码">
        <el-input v-model="pwdForm.newPassword" type="password" show-password placeholder="至少6位字符" />
      </el-form-item>
      <el-form-item label="确认新密码">
        <el-input v-model="pwdForm.confirmPassword" type="password" show-password placeholder="再次输入新密码" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="pwdDialogVisible = false">取消</el-button>
      <el-button type="primary" @click="submitChangePassword">确认修改</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api, ADMIN_STAFF_KEY, ADMIN_TOKEN_KEY } from './api';
import DashboardView from './views/DashboardView.vue';
import BookingView from './views/BookingView.vue';
import PosView from './views/PosView.vue';
import MobilePosView from './views/MobilePosView.vue';
import CustodyView from './views/CustodyView.vue';
import MembersReferralView from './views/MembersReferralView.vue';
import CampaignsView from './views/CampaignsView.vue';
import InventoryView from './views/InventoryView.vue';
import SettingsRbacView from './views/SettingsRbacView.vue';

const staff = ref<any>(null);
const loggingIn = ref(false);
const loginForm = ref({ username: '', password: '' });
const passwordInputRef = ref<any>(null);

function focusPasswordInput() {
  passwordInputRef.value?.focus?.();
}

const pwdDialogVisible = ref(false);
const pwdForm = ref({ oldPassword: '', newPassword: '', confirmPassword: '' });

const clubSettings = ref<any>({
  club_name: '瀾庭',
  club_full_name: '澜庭雅集 · 私密会所',
  club_subtitle: 'PRIVATE MANOR',
  logo_text: '瀾',
  logo_url: '',
});

const activeMenu = ref(resolveInitialMenu());
const mobileNavOpen = ref(false);

function resolveInitialMenu(): string {
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const tabParam = (params.get('tab') || params.get('mode') || '').toLowerCase();
  if (
    hash.includes('mobile-pos') ||
    hash.includes('mobile_pos') ||
    window.location.pathname.toLowerCase().includes('mobile-pos') ||
    tabParam === 'mobile-pos' ||
    tabParam === 'mobile_pos'
  ) {
    return 'mobile_pos';
  }
  return 'dashboard';
}

const menuItems = [
  {
    key: 'dashboard',
    num: '壹',
    label: '总揽看板',
    en: 'OVERVIEW',
    title: '会所经营总揽与今日内务看板',
    subtitle: '实时监控储值资金池、今日私宴忌口警示与雪茄房恒温遥测',
  },
  {
    key: 'bookings',
    num: '贰',
    label: '席位排房',
    en: 'BOOKING',
    title: '私宴包厢与棋牌席位 · 排房控台',
    subtitle: '执行「私宴提前预订校验」及「餐饮棋牌连带互斥锁」，关联主厨忌口谱',
  },
  {
    key: 'pos',
    num: '叁',
    label: '动态收银',
    en: 'CASHIER',
    title: '茗茶佳酿点单与双因子安全收银台',
    subtitle: '扫贵宾60秒动态码 + 会员本人6位独立支付密码二次核验，一键入窖寄养',
  },
  {
    key: 'mobile_pos',
    num: '肆',
    label: '手机收银',
    en: 'MOBILE POS',
    title: '移动执事掌上扫码收银与现场入金终端',
    subtitle: '支持包厢现场手机扫会员动态码发起消费扣款或办理储值入金',
  },
  {
    key: 'custody',
    num: '伍',
    label: '私藏窖仓',
    en: 'CELLAR',
    title: '私藏酒窖茶仓与西班牙雪松木雪茄房',
    subtitle: '存酒存茶余量核销、雪茄恒温恒湿巡检日志及30天临期预警',
  },
  {
    key: 'members',
    num: '陆',
    label: '会籍引荐',
    en: 'MEMBERS',
    title: '会员名册、引荐关系人工绑定与一级积分引擎',
    subtitle: '支持人工绑定/变更会员引荐人、储值调账、白名单挂账清账与族谱树',
  },
  {
    key: 'campaigns',
    num: '柒',
    label: '礼遇活动',
    en: 'CAMPAIGN',
    title: '会所营销活动配置（赠积分 · 赠现金礼金 · 赠实物藏品）',
    subtitle: '配置储值满赠与消费满额礼遇，达标自动派发礼金、积分及实物入库',
  },
  {
    key: 'inventory',
    num: '捌',
    label: '库存盘点',
    en: 'INVENTORY',
    title: '名茶佳酿雪茄库存台账与实物盘点平账系统',
    subtitle: '采购入库、损耗出库、安全库存预警及周期性实物盘点盈亏自动平账',
  },
  {
    key: 'settings',
    num: '玖',
    label: '品牌权限',
    en: 'SETTINGS',
    title: '会所店名品牌自定义与多级岗位权限管理',
    subtitle: '自定义会所店名、Logo印章与门楣文案，管理多级岗位分权矩阵',
  },
];

function hasPerm(key: string): boolean {
  if (!staff.value) return false;
  if (staff.value.role === 'SUPER_ADMIN') return true;
  const perms: string[] = staff.value.permissions || [];
  return perms.includes(key);
}

const visibleMenuItems = computed(() => menuItems.filter((m) => hasPerm(m.key)));

const canReturnAdmin = computed(() => visibleMenuItems.value.some((m) => m.key !== 'mobile_pos'));

const currentMenuObj = computed(
  () => visibleMenuItems.value.find((m) => m.key === activeMenu.value) || visibleMenuItems.value[0]
);

function selectMenu(key: string) {
  activeMenu.value = key;
  mobileNavOpen.value = false;
  if (key === 'mobile_pos') {
    if (window.location.hash !== '#/mobile-pos') {
      window.location.hash = '#/mobile-pos';
    }
  } else if (window.location.hash.toLowerCase().includes('mobile')) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

function exitMobilePos() {
  const target = visibleMenuItems.value.find((m) => m.key !== 'mobile_pos');
  if (target) {
    selectMenu(target.key);
  }
}

function ensureValidActiveMenu() {
  if (!hasPerm(activeMenu.value) && visibleMenuItems.value.length > 0) {
    activeMenu.value = visibleMenuItems.value[0].key;
  }
}

async function handleLogin() {
  if (!loginForm.value.username.trim() || !loginForm.value.password) {
    ElMessage.warning('请输入管理账号与安全密令');
    return;
  }
  loggingIn.value = true;
  try {
    const res: any = await api.staffLogin({
      username: loginForm.value.username.trim(),
      password: loginForm.value.password,
    });
    localStorage.setItem(ADMIN_TOKEN_KEY, res.token);
    localStorage.setItem(ADMIN_STAFF_KEY, JSON.stringify(res.staff));
    staff.value = res.staff;
    loginForm.value.password = '';
    ensureValidActiveMenu();
    ElMessage.success(`欢迎归位，${res.staff.name}（${res.staff.roleName}）`);
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    loggingIn.value = false;
  }
}

function handleLogout() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_STAFF_KEY);
  staff.value = null;
}

async function submitChangePassword() {
  if (!pwdForm.value.oldPassword || !pwdForm.value.newPassword) {
    ElMessage.warning('请填写当前密码与新密码');
    return;
  }
  if (pwdForm.value.newPassword !== pwdForm.value.confirmPassword) {
    ElMessage.warning('两次输入的新密码不一致');
    return;
  }
  try {
    await api.changeMyPassword({
      oldPassword: pwdForm.value.oldPassword,
      newPassword: pwdForm.value.newPassword,
    });
    ElMessage.success('登录密码已更新');
    pwdDialogVisible.value = false;
    pwdForm.value = { oldPassword: '', newPassword: '', confirmPassword: '' };
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function loadClubSettings() {
  try {
    const s = await api.getClubSettings();
    if (s && s.club_name) {
      clubSettings.value = s;
      document.title = `${s.club_name} · 会所内务管理后台`;
    }
  } catch {
    // ignore
  }
}

async function refreshCurrentStaffProfile() {
  if (!localStorage.getItem(ADMIN_TOKEN_KEY)) return;
  try {
    const me = await api.getMe();
    if (me && me.id) {
      staff.value = me;
      localStorage.setItem(ADMIN_STAFF_KEY, JSON.stringify(me));
      ensureValidActiveMenu();
    }
  } catch {
    handleLogout();
  }
}

function handleHashChange() {
  const next = resolveInitialMenu();
  if (hasPerm(next)) {
    activeMenu.value = next;
  } else if (activeMenu.value === 'mobile_pos') {
    ensureValidActiveMenu();
  }
}

onMounted(async () => {
  window.addEventListener('hashchange', handleHashChange);
  await loadClubSettings();
  const savedToken = localStorage.getItem(ADMIN_TOKEN_KEY);
  if (savedToken) {
    await refreshCurrentStaffProfile();
  }
});

onUnmounted(() => {
  window.removeEventListener('hashchange', handleHashChange);
});
</script>
