<template>
  <div>
    <el-tabs v-model="activeTab" type="border-card">
      <!-- Tab 1: 会所店名、Logo与品牌参数自定义 -->
      <el-tab-pane label="会所店名、Logo与品牌自定义" name="brand">
        <el-row :gutter="20">
          <el-col :span="15">
            <el-form label-position="top" size="small">
              <!-- 分组一：品牌名号与门楣规制 -->
              <div class="form-group-title">壹 · 品牌名号与门楣规制</div>
              <el-row :gutter="14">
                <el-col :span="12">
                  <el-form-item label="会所品牌简称">
                    <el-input v-model="brandForm.club_name" placeholder="如：瀾庭 / 雲庐 / 品百味" />
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="英文品牌副标">
                    <el-input v-model="brandForm.club_subtitle" placeholder="如：LANTING PRIVATE CLUB" />
                  </el-form-item>
                </el-col>
                <el-col :span="16">
                  <el-form-item label="会所完整全称（登录门楣展示）">
                    <el-input v-model="brandForm.club_full_name" placeholder="如：澜庭雅集 · 私密会所" />
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="徽标印章单字">
                    <el-input v-model="brandForm.logo_text" maxlength="2" placeholder="如：瀾" />
                  </el-form-item>
                </el-col>
              </el-row>

              <!-- 分组二：徽章与 Logo 视觉样式 -->
              <div class="form-group-title" style="margin-top: 8px">贰 · 徽章印信与 Logo 设置</div>
              <el-form-item label="选择内置东方徽印，或填入自定义图片地址">
                <div style="display: flex; gap: 10px; width: 100%; margin-bottom: 8px; flex-wrap: wrap">
                  <div
                    class="logo-preset-btn"
                    :class="{ active: logoMode === 'text' }"
                    @click="selectTextSeal"
                  >
                    <div class="preset-thumb text-seal">{{ brandForm.logo_text || '瀾' }}</div>
                    <div>
                      <div class="preset-name">东方文字方印</div>
                      <div class="preset-desc">随印章单字实时变化</div>
                    </div>
                  </div>
                  <div
                    class="logo-preset-btn"
                    :class="{ active: logoMode === 'crest' }"
                    @click="applyPresetLogo('crest')"
                  >
                    <img :src="presetSvgUrl('crest')" class="preset-thumb" alt="crest" />
                    <div>
                      <div class="preset-name">古铜金纹章</div>
                      <div class="preset-desc">经典黑金棱纹徽章</div>
                    </div>
                  </div>
                  <div
                    class="logo-preset-btn"
                    :class="{ active: logoMode === 'seal' }"
                    @click="applyPresetLogo('seal')"
                  >
                    <img :src="presetSvgUrl('seal')" class="preset-thumb" alt="seal" />
                    <div>
                      <div class="preset-name">朱砂传世方印</div>
                      <div class="preset-desc">朱红传统印信图章</div>
                    </div>
                  </div>
                </div>

                <div v-if="isBuiltinSvg" style="display: flex; align-items: center; gap: 10px; width: 100%">
                  <el-tag type="warning" size="small">当前已启用内置东方矢量徽章</el-tag>
                  <el-button size="small" link type="primary" @click="switchToCustomUrl">改为输入外部图片 URL</el-button>
                  <el-button size="small" link type="info" @click="selectTextSeal">恢复文字方印</el-button>
                </div>
                <el-input
                  v-else
                  v-model="brandForm.logo_url"
                  placeholder="可选填入外部图片 URL（留空则自动使用左侧「东方文字方印」）"
                  clearable
                />
              </el-form-item>

              <!-- 分组三：会员端卷首文案与执事通联 -->
              <div class="form-group-title" style="margin-top: 8px">叁 · 会员端卷首文案与执事通联</div>
              <el-row :gutter="14">
                <el-col :span="8">
                  <el-form-item label="首页卷首角标">
                    <el-input v-model="brandForm.hero_badge" placeholder="如：岁时雅集" />
                  </el-form-item>
                </el-col>
                <el-col :span="16">
                  <el-form-item label="首页主标题">
                    <el-input v-model="brandForm.hero_title" placeholder="如：大隐于市 · 盛筵待知音" />
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="会所营业时段">
                    <el-input v-model="brandForm.open_hours" placeholder="11:00 - 23:30" />
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="执事联系电话">
                    <el-input v-model="brandForm.contact_phone" placeholder="021-68889999" />
                  </el-form-item>
                </el-col>
                <el-col :span="24">
                  <el-form-item label="会所私宅地址">
                    <el-input v-model="brandForm.club_address" />
                  </el-form-item>
                </el-col>
                <el-col :span="24">
                  <el-form-item label="会员端专属访问域名（用于生成引荐注册链接，如 https://vip.example.com 或 http://192.168.1.8:8081）">
                    <el-input v-model="brandForm.client_portal_url" placeholder="留空时自动根据当前后台主机推断会员端地址" />
                  </el-form-item>
                </el-col>
                <el-col :span="24">
                  <el-form-item label="首页意境导语">
                    <el-input v-model="brandForm.hero_desc" type="textarea" :rows="2" />
                  </el-form-item>
                </el-col>
              </el-row>

              <div style="margin-top: 4px">
                <el-button type="primary" size="default" @click="saveBrandSettings">保存品牌配置并同步全端</el-button>
              </div>
            </el-form>
          </el-col>

          <!-- 右侧：双端实时视觉预览 -->
          <el-col :span="9">
            <div class="form-group-title">会员移动端 · 卷首卡片预览</div>
            <div
              style="
                background: #12100d;
                color: #efe9de;
                border: 1px solid rgba(197, 160, 89, 0.4);
                border-radius: 8px;
                padding: 18px;
              "
            >
              <div style="display: flex; align-items: center; gap: 11px; padding-bottom: 12px; border-bottom: 1px solid rgba(197,160,89,0.18)">
                <img
                  v-if="brandForm.logo_url"
                  :src="brandForm.logo_url"
                  style="width: 36px; height: 36px; border-radius: 5px; object-fit: cover; border: 1px solid #c5a059; flex-shrink: 0"
                />
                <div
                  v-else
                  style="
                    width: 36px;
                    height: 36px;
                    border-radius: 5px;
                    background: linear-gradient(135deg, #2a2218, #14100b);
                    border: 1px solid #c5a059;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-family: var(--font-serif);
                    font-size: 17px;
                    font-weight: 700;
                    color: #e4cc97;
                    flex-shrink: 0;
                  "
                >
                  {{ brandForm.logo_text || '瀾' }}
                </div>
                <div style="min-width: 0">
                  <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; color: #e4cc97; letter-spacing: 3px">
                    {{ brandForm.club_name }}
                  </div>
                  <div style="font-family: var(--font-num); font-size: 9.5px; color: #9c9181; letter-spacing: 1.8px">
                    {{ brandForm.club_subtitle }}
                  </div>
                </div>
              </div>

              <div style="margin-top: 12px">
                <span class="seal-pill">{{ brandForm.hero_badge }}</span>
                <div style="font-family: var(--font-serif); font-size: 15px; font-weight: 600; margin-top: 8px; color: #fff">
                  {{ brandForm.hero_title }}
                </div>
                <div style="font-size: 11.5px; color: #a89f90; line-height: 1.65; margin-top: 6px">
                  {{ brandForm.hero_desc }}
                </div>
                <div style="margin-top: 12px; padding-top: 9px; border-top: 1px dashed rgba(197,160,89,0.2); font-size: 11px; color: #c5a059">
                  营业时段：{{ brandForm.open_hours }} · 专线：{{ brandForm.contact_phone }}
                </div>
              </div>
            </div>

            <div class="form-group-title" style="margin-top: 16px">管理后台 · 左侧门楣预览</div>
            <div
              style="
                background: #12100d;
                border: 1px solid rgba(197, 160, 89, 0.35);
                border-radius: 6px;
                padding: 12px 14px;
                display: flex;
                align-items: center;
                gap: 11px;
              "
            >
              <div class="brand-emblem">
                <img v-if="brandForm.logo_url" :src="brandForm.logo_url" alt="logo" />
                <span v-else>{{ brandForm.logo_text || '瀾' }}</span>
              </div>
              <div style="min-width: 0">
                <div class="brand-title">{{ brandForm.club_name || '瀾庭' }} · 内务</div>
                <span class="brand-sub">{{ brandForm.club_subtitle || 'PRIVATE MANOR' }}</span>
              </div>
            </div>
            <div style="margin-top: 10px; font-size: 11.5px; color: var(--ink-secondary); line-height: 1.6">
              提示：点击左侧「保存品牌配置并同步全端」后，后台侧边栏、管理登录页及会员手机端顶部将立即同步更新。
            </div>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- Tab 2: 多级管理功能（分角色：董事长、财务、采购、收银、客户经理） -->
      <el-tab-pane label="多级角色权限矩阵与员工账号管理" name="rbac">
        <div style="margin-bottom: 18px">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
            <div>
              <span style="font-family: var(--font-serif); font-weight: 600; font-size: 13.5px">
                一、会所五级岗位角色与模块权限配置
              </span>
              <span style="font-size: 11.5px; color: var(--ink-secondary); margin-left: 10px">
                勾选各角色可访问的后台功能模块，点击「保存权限」即时生效
              </span>
            </div>
          </div>

          <el-table :data="roles" size="small" border>
            <el-table-column prop="role_code" label="角色编码" width="135" />
            <el-table-column prop="role_name" label="岗位角色名称" width="135" />
            <el-table-column prop="description" label="岗位职责说明" min-width="190" />
            <el-table-column label="授权可访问模块（多级权限控制）" min-width="430">
              <template #default="{ row }">
                <el-checkbox-group v-model="row.permissions" :disabled="row.role_code === 'SUPER_ADMIN'">
                  <el-checkbox
                    v-for="mod in allModules"
                    :key="mod.code"
                    :label="mod.code"
                    :value="mod.code"
                    style="margin-right: 12px"
                  >
                    {{ mod.name }}
                  </el-checkbox>
                </el-checkbox-group>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="90" fixed="right">
              <template #default="{ row }">
                <el-button
                  type="primary"
                  size="small"
                  :disabled="row.role_code === 'SUPER_ADMIN'"
                  @click="saveRolePermissions(row)"
                >
                  保存权限
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <!-- 员工账号列表 -->
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px">
            <div>
              <span style="font-family: var(--font-serif); font-weight: 600; font-size: 13.5px">
                二、各岗位员工账号与访问授权管理
              </span>
            </div>
            <el-button type="primary" size="small" @click="staffDialog = true">新增岗位员工账号</el-button>
          </div>

          <el-table :data="staffList" size="small" stripe>
            <el-table-column prop="username" label="登录账号" width="125" />
            <el-table-column prop="name" label="员工姓名" width="155" />
            <el-table-column label="所属岗位角色" width="160">
              <template #default="{ row }">
                <el-tag size="small" :type="row.role === 'SUPER_ADMIN' ? 'danger' : 'warning'">
                  {{ row.roleName }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="当前授权模块数" width="130">
              <template #default="{ row }">{{ row.permissions?.length || 0 }} 个模块</template>
            </el-table-column>
            <el-table-column label="账号状态" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="row.is_active ? 'success' : 'info'">
                  {{ row.is_active ? '在职启用' : '已停用' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="created_at" label="创建时间" width="160" />
            <el-table-column label="管理操作" min-width="150" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" link size="small" @click="openEditStaff(row)">
                  变更岗位 / 重置密码 / 状态
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- Tab 3: 支付与短信网关配置 (微信支付 / 支付宝 / 云短信) -->
      <el-tab-pane label="支付与短信网关配置" name="gateways">
        <el-alert
          type="info"
          :closable="false"
          style="margin-bottom: 14px"
          title="所有商户密钥、RSA 私钥与短信 AccessKeySecret 均采用 AES-256-GCM 加密存储于服务端；保存后页面仅展示脱敏掩码。留空掩码保存将保留原已存密钥。"
        />

        <el-row :gutter="16">
          <!-- 1. 微信支付 v3 配置 -->
          <el-col :span="12">
            <el-card shadow="never" style="margin-bottom: 16px">
              <template #header>
                <div style="display: flex; justify-content: space-between; align-items: center">
                  <div>
                    <span style="font-weight: 600">微信支付 v3 商户配置</span>
                    <el-tag
                      size="small"
                      style="margin-left: 8px"
                      :type="gatewayStates.WECHAT_PAY?.ready ? 'success' : gatewayStates.WECHAT_PAY?.isEnabled ? 'warning' : 'info'"
                    >
                      {{
                        gatewayStates.WECHAT_PAY?.ready
                          ? `已配置 (${gatewayStates.WECHAT_PAY.mode})`
                          : gatewayStates.WECHAT_PAY?.mode || 'SIMULATED'
                      }}
                    </el-tag>
                  </div>
                  <el-switch v-model="wechatForm.isEnabled" active-text="启用通道" />
                </div>
              </template>

              <el-form label-width="115px" size="small">
                <el-form-item label="运行模式">
                  <el-radio-group v-model="wechatForm.mode">
                    <el-radio-button value="SIMULATED">模拟记账</el-radio-button>
                    <el-radio-button value="SANDBOX">沙箱测试</el-radio-button>
                    <el-radio-button value="PRODUCTION">正式生产</el-radio-button>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="应用 AppID">
                  <el-input v-model="wechatForm.config.appId" placeholder="wx1234567890abcdef" />
                </el-form-item>
                <el-form-item label="商户号 MchID">
                  <el-input v-model="wechatForm.config.mchId" placeholder="190000xxxx" />
                </el-form-item>
                <el-form-item label="证书序列号">
                  <el-input v-model="wechatForm.config.certSerialNo" placeholder="商户 API 证书序列号" />
                </el-form-item>
                <el-form-item label="APIv3 密钥">
                  <el-input
                    v-model="wechatForm.config.apiV3Key"
                    show-password
                    placeholder="32位 APIv3 密钥（已保存则显示脱敏掩码）"
                  />
                </el-form-item>
                <el-form-item label="商户私钥 PEM">
                  <el-input
                    v-model="wechatForm.config.privateKeyPem"
                    type="textarea"
                    :rows="3"
                    placeholder="-----BEGIN PRIVATE KEY----- ...（已加密存储）"
                  />
                </el-form-item>
                <el-form-item label="异步回调 URL">
                  <el-input v-model="wechatForm.config.notifyUrl" placeholder="https://your-domain.com/api/pay/wechat/notify" />
                </el-form-item>
                <el-form-item label="门店静态收款码 URL(选填)">
                  <el-input
                    v-model="wechatForm.config.staticQrUrl"
                    placeholder="模拟/未接商户号时可填门店微信收款码图片地址或内容；留空自动生成动态订单码"
                  />
                </el-form-item>
                <div style="display: flex; justify-content: space-between; align-items: center">
                  <span style="font-size: 11px; color: var(--ink-secondary)">
                    {{ gatewayStates.WECHAT_PAY?.updatedAt ? `最近更新：${gatewayStates.WECHAT_PAY.updatedAt}` : '尚未保存过配置' }}
                  </span>
                  <div>
                    <el-button size="small" @click="handleValidateGateway('WECHAT_PAY')">自检格式</el-button>
                    <el-button type="primary" size="small" @click="handleSaveGateway('WECHAT_PAY')">保存微信配置</el-button>
                  </div>
                </div>
              </el-form>
            </el-card>
          </el-col>

          <!-- 2. 支付宝开放平台 RSA2 配置 -->
          <el-col :span="12">
            <el-card shadow="never" style="margin-bottom: 16px">
              <template #header>
                <div style="display: flex; justify-content: space-between; align-items: center">
                  <div>
                    <span style="font-weight: 600">支付宝开放平台 RSA2 配置</span>
                    <el-tag
                      size="small"
                      style="margin-left: 8px"
                      :type="gatewayStates.ALIPAY?.ready ? 'success' : gatewayStates.ALIPAY?.isEnabled ? 'warning' : 'info'"
                    >
                      {{
                        gatewayStates.ALIPAY?.ready
                          ? `已配置 (${gatewayStates.ALIPAY.mode})`
                          : gatewayStates.ALIPAY?.mode || 'SIMULATED'
                      }}
                    </el-tag>
                  </div>
                  <el-switch v-model="alipayForm.isEnabled" active-text="启用通道" />
                </div>
              </template>

              <el-form label-width="115px" size="small">
                <el-form-item label="运行模式">
                  <el-radio-group v-model="alipayForm.mode" @change="onAlipayModeChange">
                    <el-radio-button value="SIMULATED">模拟记账</el-radio-button>
                    <el-radio-button value="SANDBOX">沙箱测试</el-radio-button>
                    <el-radio-button value="PRODUCTION">正式生产</el-radio-button>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="应用 AppID">
                  <el-input v-model="alipayForm.config.appId" placeholder="202100xxxxxxxxxx" />
                </el-form-item>
                <el-form-item label="商户 PID (选填)">
                  <el-input v-model="alipayForm.config.pid" placeholder="2088xxxxxxxxxxxx" />
                </el-form-item>
                <el-form-item label="网关地址">
                  <el-input v-model="alipayForm.config.gatewayUrl" placeholder="https://openapi.alipay.com/gateway.do" />
                </el-form-item>
                <el-form-item label="应用私钥 RSA2">
                  <el-input
                    v-model="alipayForm.config.appPrivateKey"
                    type="textarea"
                    :rows="2"
                    placeholder="MIIEvQIBADANBgkqhkiG9w0B...（已加密存储）"
                  />
                </el-form-item>
                <el-form-item label="支付宝公钥">
                  <el-input
                    v-model="alipayForm.config.alipayPublicKey"
                    type="textarea"
                    :rows="2"
                    placeholder="MIIBIjANBgkqhkiG9w0BAQEF...（已加密存储）"
                  />
                </el-form-item>
                <el-form-item label="异步回调 URL">
                  <el-input v-model="alipayForm.config.notifyUrl" placeholder="https://your-domain.com/api/pay/alipay/notify" />
                </el-form-item>
                <el-form-item label="门店静态收款码 URL(选填)">
                  <el-input
                    v-model="alipayForm.config.staticQrUrl"
                    placeholder="模拟/未接商户号时可填门店支付宝收款码图片地址或内容；留空自动生成动态订单码"
                  />
                </el-form-item>
                <div style="display: flex; justify-content: space-between; align-items: center">
                  <span style="font-size: 11px; color: var(--ink-secondary)">
                    {{ gatewayStates.ALIPAY?.updatedAt ? `最近更新：${gatewayStates.ALIPAY.updatedAt}` : '尚未保存过配置' }}
                  </span>
                  <div>
                    <el-button size="small" @click="handleValidateGateway('ALIPAY')">自检格式</el-button>
                    <el-button type="primary" size="small" @click="handleSaveGateway('ALIPAY')">保存支付宝配置</el-button>
                  </div>
                </div>
              </el-form>
            </el-card>
          </el-col>
        </el-row>

        <!-- 2.5 微信公众号自动登录与绑定配置 -->
        <el-card shadow="never" style="margin-bottom: 16px">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <div>
                <span style="font-weight: 600">微信公众号自动登录与绑定 (WeChat OAuth2 H5)</span>
                <el-tag
                  size="small"
                  style="margin-left: 8px"
                  :type="gatewayStates.WECHAT_MP?.ready ? 'success' : gatewayStates.WECHAT_MP?.isEnabled ? 'warning' : 'info'"
                >
                  {{ gatewayStates.WECHAT_MP?.ready ? '实盘授权已就绪' : gatewayStates.WECHAT_MP?.mode || 'SIMULATED' }}
                </el-tag>
              </div>
              <el-switch v-model="wechatMpForm.isEnabled" active-text="启用微信绑定与自动登录" />
            </div>
          </template>

          <el-form label-width="140px" size="small">
            <el-row :gutter="16">
              <el-col :span="12" :xs="24">
                <el-form-item label="运行模式">
                  <el-radio-group v-model="wechatMpForm.mode">
                    <el-radio-button value="SIMULATED">本地免密模拟</el-radio-button>
                    <el-radio-button value="LIVE">微信服务号实盘</el-radio-button>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="公众号 AppID">
                  <el-input v-model="wechatMpForm.config.appId" placeholder="wx..." />
                </el-form-item>
                <el-form-item label="公众号 AppSecret">
                  <el-input
                    v-model="wechatMpForm.config.appSecret"
                    show-password
                    placeholder="AES-256-GCM 加密保存，留空掩码保持不变"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="12" :xs="24">
                <el-form-item label="网页授权 Scope">
                  <el-radio-group v-model="wechatMpForm.config.oauthScope">
                    <el-radio-button value="snsapi_base">静默授权 (snsapi_base)</el-radio-button>
                    <el-radio-button value="snsapi_userinfo">弹窗授权 (snsapi_userinfo)</el-radio-button>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="访问自动登录">
                  <el-switch v-model="wechatMpForm.config.autoLoginEnabled" active-text="已绑定微信进入会所自动登录" />
                </el-form-item>
                <div style="font-size: 11px; color: var(--ink-secondary); line-height: 1.6; padding-left: 14px">
                  提示：本地/局域网使用「本地免密模拟」即可体验完整微信绑定与无感自动登录；部署公网域名并配置微信公众平台网页授权域名后，切换为「微信服务号实盘」即可直连微信 OAuth2。
                </div>
              </el-col>
            </el-row>

            <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px">
              <span style="font-size: 11px; color: var(--ink-secondary)">
                {{ gatewayStates.WECHAT_MP?.updatedAt ? `最近更新：${gatewayStates.WECHAT_MP.updatedAt}` : '尚未保存过配置' }}
              </span>
              <div>
                <el-button size="small" @click="handleValidateGateway('WECHAT_MP')">自检格式</el-button>
                <el-button type="primary" size="small" @click="handleSaveGateway('WECHAT_MP')">保存公众号配置</el-button>
              </div>
            </div>
          </el-form>
        </el-card>

        <!-- 2.6 微信小程序与手机号一键登录配置 -->
        <el-row :gutter="16" style="margin-bottom: 16px">
          <el-col :span="12" :xs="24">
            <el-card shadow="never">
              <template #header>
                <div style="display: flex; justify-content: space-between; align-items: center">
                  <div>
                    <span style="font-weight: 600">微信小程序 & 一键手机号登录</span>
                    <el-tag
                      size="small"
                      style="margin-left: 8px"
                      :type="gatewayStates.WECHAT_MINIAPP?.ready ? 'success' : gatewayStates.WECHAT_MINIAPP?.isEnabled ? 'warning' : 'info'"
                    >
                      {{ gatewayStates.WECHAT_MINIAPP?.ready ? '小程序实盘就绪' : gatewayStates.WECHAT_MINIAPP?.mode || 'SIMULATED' }}
                    </el-tag>
                  </div>
                  <el-switch v-model="miniappForm.isEnabled" active-text="启用小程序通道" />
                </div>
              </template>

              <el-form label-width="135px" size="small">
                <el-form-item label="运行模式">
                  <el-radio-group v-model="miniappForm.mode">
                    <el-radio-button value="SIMULATED">本地模拟调试</el-radio-button>
                    <el-radio-button value="LIVE">小程序正式实盘</el-radio-button>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="小程序 AppID">
                  <el-input v-model="miniappForm.config.appId" placeholder="wx..." />
                </el-form-item>
                <el-form-item label="小程序 AppSecret">
                  <el-input
                    v-model="miniappForm.config.appSecret"
                    show-password
                    placeholder="AES-256-GCM 加密保存，留空掩码保持不变"
                  />
                </el-form-item>
                <el-form-item label="手机号一键登录">
                  <el-switch
                    v-model="miniappForm.config.phoneQuickLoginEnabled"
                    active-text="允许 getPhoneNumber 一键登录"
                  />
                </el-form-item>
                <el-form-item label="新客自动入会">
                  <el-switch
                    v-model="miniappForm.config.autoRegisterEnabled"
                    active-text="首次一键登录自动开卡绑定"
                  />
                </el-form-item>
                <el-form-item label="自动开卡等级">
                  <el-radio-group v-model="miniappForm.config.defaultLevel">
                    <el-radio-button value="GOLD">尊享金卡</el-radio-button>
                    <el-radio-button value="BLACK">黑金创始</el-radio-button>
                  </el-radio-group>
                </el-form-item>
                <div style="display: flex; justify-content: space-between; align-items: center">
                  <span style="font-size: 11px; color: var(--ink-secondary)">
                    {{ gatewayStates.WECHAT_MINIAPP?.updatedAt ? `最近更新：${gatewayStates.WECHAT_MINIAPP.updatedAt}` : '尚未保存过配置' }}
                  </span>
                  <div>
                    <el-button size="small" @click="handleValidateGateway('WECHAT_MINIAPP')">自检格式</el-button>
                    <el-button type="primary" size="small" @click="handleSaveGateway('WECHAT_MINIAPP')">保存小程序配置</el-button>
                  </div>
                </div>
              </el-form>
            </el-card>
          </el-col>

          <!-- 2.7 全端一键登录与防爆破策略总控 -->
          <el-col :span="12" :xs="24">
            <el-card shadow="never">
              <template #header>
                <div style="display: flex; justify-content: space-between; align-items: center">
                  <span style="font-weight: 600">全端登录策略与一键登录总控</span>
                  <el-tag size="small" type="success">实时生效</el-tag>
                </div>
              </template>

              <el-form label-width="165px" size="small">
                <el-form-item label="手机号 + 6位安全密码">
                  <el-switch v-model="authPolicyForm.config.passwordLoginEnabled" active-text="允许密码登录" />
                </el-form-item>
                <el-form-item label="短信验证码一键登录">
                  <el-switch v-model="authPolicyForm.config.smsQuickLoginEnabled" active-text="允许短信一键登录" />
                </el-form-item>
                <el-form-item label="公众号 H5 无感自动登录">
                  <el-switch v-model="authPolicyForm.config.wechatMpAutoLoginEnabled" active-text="允许公众号自动登录" />
                </el-form-item>
                <el-form-item label="小程序手机号一键登录">
                  <el-switch v-model="authPolicyForm.config.miniappQuickLoginEnabled" active-text="允许小程序一键登录" />
                </el-form-item>
                <el-form-item label="短信验证码有效期(分钟)">
                  <el-input-number v-model="authPolicyForm.config.smsCodeTtlMinutes" :min="1" :max="30" />
                </el-form-item>
                <el-form-item label="密码连错锁定阈值(次)">
                  <el-input-number v-model="authPolicyForm.config.maxLoginFailCount" :min="3" :max="10" />
                </el-form-item>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px">
                  <span style="font-size: 11px; color: var(--ink-secondary)">
                    {{ gatewayStates.AUTH_LOGIN_POLICY?.updatedAt ? `最近更新：${gatewayStates.AUTH_LOGIN_POLICY.updatedAt}` : '默认安全策略运行中' }}
                  </span>
                  <div>
                    <el-button size="small" @click="handleValidateGateway('AUTH_LOGIN_POLICY')">自检策略</el-button>
                    <el-button type="primary" size="small" @click="handleSaveGateway('AUTH_LOGIN_POLICY')">保存登录策略</el-button>
                  </div>
                </div>
              </el-form>
            </el-card>
          </el-col>
        </el-row>

        <!-- 3. 云短信网关配置 -->
        <el-card shadow="never">
          <template #header>
            <div style="display: flex; justify-content: space-between; align-items: center">
              <div>
                <span style="font-weight: 600">云短信网关与业务模板配置 (SMS Gateway)</span>
                <el-tag
                  size="small"
                  style="margin-left: 8px"
                  :type="gatewayStates.SMS_GATEWAY?.ready ? 'success' : gatewayStates.SMS_GATEWAY?.isEnabled ? 'warning' : 'info'"
                >
                  {{
                    gatewayStates.SMS_GATEWAY?.ready
                      ? `已启用 (${smsForm.config.provider})`
                      : smsForm.config.provider || 'SIMULATED'
                  }}
                </el-tag>
              </div>
              <el-switch v-model="smsForm.isEnabled" active-text="启用云短信派发" />
            </div>
          </template>

          <el-form label-width="135px" size="small">
            <el-row :gutter="16">
              <el-col :span="12">
                <el-form-item label="短信服务商">
                  <el-radio-group v-model="smsForm.config.provider">
                    <el-radio-button value="SIMULATED">本地脱敏模拟</el-radio-button>
                    <el-radio-button value="ALIYUN">阿里云短信</el-radio-button>
                    <el-radio-button value="TENCENT">腾讯云短信</el-radio-button>
                  </el-radio-group>
                </el-form-item>
                <el-form-item label="AccessKey ID">
                  <el-input v-model="smsForm.config.accessKeyId" placeholder="阿里云 AccessKeyId 或 腾讯云 SecretId" />
                </el-form-item>
                <el-form-item label="AccessKey Secret">
                  <el-input
                    v-model="smsForm.config.accessKeySecret"
                    show-password
                    placeholder="加密保存，留空掩码不覆盖原密钥"
                  />
                </el-form-item>
                <el-form-item label="已备案短信签名">
                  <el-input v-model="smsForm.config.signName" placeholder="例：澜庭私邸" />
                </el-form-item>
                <el-form-item label="腾讯云 SdkAppId" v-if="smsForm.config.provider === 'TENCENT'">
                  <el-input v-model="smsForm.config.sdkAppId" placeholder="1400xxxxxx" />
                </el-form-item>
                <el-form-item label="服务地域 Region">
                  <el-input v-model="smsForm.config.region" placeholder="cn-hangzhou / ap-guangzhou" />
                </el-form-item>
              </el-col>

              <el-col :span="12">
                <div style="font-size: 12px; font-weight: 600; color: #3a3126; margin-bottom: 8px">
                  各业务场景云端审核模板 CODE / ID 映射：
                </div>
                <el-form-item label="预订成功通知">
                  <el-input v-model="smsForm.config.templates.SMS_BOOKING_CONFIRMED" placeholder="如 SMS_465xxxxxx" />
                </el-form-item>
                <el-form-item label="预订取消与定金">
                  <el-input v-model="smsForm.config.templates.SMS_BOOKING_CANCELLED" placeholder="如 SMS_465xxxxxx" />
                </el-form-item>
                <el-form-item label="候补空出提醒">
                  <el-input v-model="smsForm.config.templates.SMS_WAITLIST_AVAILABLE" placeholder="如 SMS_465xxxxxx" />
                </el-form-item>
                <el-form-item label="储值入金提醒">
                  <el-input v-model="smsForm.config.templates.SMS_RECHARGE_SUCCESS" placeholder="如 SMS_465xxxxxx" />
                </el-form-item>
                <el-form-item label="消费结账提醒">
                  <el-input v-model="smsForm.config.templates.SMS_ORDER_PAID" placeholder="如 SMS_465xxxxxx" />
                </el-form-item>
                <el-form-item label="私藏转赠通知">
                  <el-input v-model="smsForm.config.templates.SMS_ASSET_RECEIVED" placeholder="如 SMS_465xxxxxx" />
                </el-form-item>
                <el-form-item label="安全验证码">
                  <el-input v-model="smsForm.config.templates.SMS_VERIFY_CODE" placeholder="如 SMS_465xxxxxx" />
                </el-form-item>
              </el-col>
            </el-row>

            <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px; padding-top: 10px; border-top: 1px solid #ebe3d3">
              <span style="font-size: 11px; color: var(--ink-secondary)">
                {{ gatewayStates.SMS_GATEWAY?.updatedAt ? `最近更新：${gatewayStates.SMS_GATEWAY.updatedAt} (${gatewayStates.SMS_GATEWAY.updatedBy})` : '尚未保存过云短信配置' }}
              </span>
              <div>
                <el-button size="small" @click="handleValidateGateway('SMS_GATEWAY')">自检完整性</el-button>
                <el-button type="primary" size="small" @click="handleSaveGateway('SMS_GATEWAY')">保存短信网关配置</el-button>
              </div>
            </div>
          </el-form>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 新增员工弹窗 -->
    <el-dialog v-model="staffDialog" title="新增会所岗位员工账号" width="440px">
      <el-form label-width="100px" size="small">
        <el-form-item label="登录用户名"><el-input v-model="staffForm.username" placeholder="如：cashier02" /></el-form-item>
        <el-form-item label="员工姓名"><el-input v-model="staffForm.name" placeholder="如：周执事 (晚班收银)" /></el-form-item>
        <el-form-item label="所属角色">
          <el-select v-model="staffForm.role" style="width: 100%">
            <el-option v-for="r in roles" :key="r.role_code" :label="r.role_name" :value="r.role_code" />
          </el-select>
        </el-form-item>
        <el-form-item label="初始登录密码"><el-input v-model="staffForm.password" type="password" show-password placeholder="请设置不少于6位的初始密码" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="staffDialog = false">取消</el-button>
        <el-button type="primary" @click="submitNewStaff">确认开通</el-button>
      </template>
    </el-dialog>

    <!-- 编辑员工弹窗 -->
    <el-dialog v-model="editStaffDialog" title="变更员工岗位角色与状态" width="440px">
      <el-form label-width="100px" size="small">
        <el-form-item label="员工姓名"><el-input v-model="editStaffForm.name" /></el-form-item>
        <el-form-item label="所属角色">
          <el-select v-model="editStaffForm.role" style="width: 100%">
            <el-option v-for="r in roles" :key="r.role_code" :label="r.role_name" :value="r.role_code" />
          </el-select>
        </el-form-item>
        <el-form-item label="重置密码"><el-input v-model="editStaffForm.newPassword" placeholder="不修改请留空" /></el-form-item>
        <el-form-item label="启用状态"><el-switch v-model="editStaffForm.is_active" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editStaffDialog = false">取消</el-button>
        <el-button type="primary" @click="submitEditStaff">保存修改</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

defineProps<{ clubSettings?: any }>();
const emit = defineEmits(['refresh-settings', 'refresh-roles']);

const activeTab = ref('brand');
const brandForm = ref<any>({
  club_name: '瀾庭',
  club_full_name: '澜庭雅集 · 私密会所',
  club_subtitle: 'LANTING PRIVATE CLUB',
  logo_text: '瀾',
  logo_url: '',
  hero_badge: '岁时雅集',
  hero_title: '大隐于市 · 盛筵待知音',
  hero_desc: '一席私宴须隔日而备，两局手谈伴古树茶香。名庄佳酿与古巴雪茄皆由专属执事为您恒温侍奉。',
  open_hours: '11:00 - 23:30',
  contact_phone: '021-68889999',
  club_address: '上海市黄浦区外滩源隐奢私宅壹号院',
  client_portal_url: '',
});

const allModules = [
  { code: 'dashboard', name: '内务总览' },
  { code: 'bookings', name: '席位排房' },
  { code: 'pos', name: '案头POS收银' },
  { code: 'mobile_pos', name: '手机扫码收银/入金' },
  { code: 'custody', name: '茶酒窖与雪茄房' },
  { code: 'members', name: '贵宾名册与引荐' },
  { code: 'campaigns', name: '营销活动管理' },
  { code: 'inventory', name: '库存与盘点' },
  { code: 'settings', name: '品牌与权限设置' },
];

const roles = ref<any[]>([]);
const staffList = ref<any[]>([]);

const staffDialog = ref(false);
const staffForm = ref({ username: '', name: '', role: 'ACCOUNT_MANAGER', password: '' });

const editStaffDialog = ref(false);
const editStaffForm = ref<any>({ id: 0, name: '', role: '', is_active: true, newPassword: '' });

// 微信支付 / 支付宝 / 云短信 / 微信公众号后台配置
const gatewayStates = ref<Record<string, any>>({});
const wechatForm = ref<any>({
  isEnabled: false,
  mode: 'SIMULATED',
  config: { appId: '', mchId: '', certSerialNo: '', apiV3Key: '', privateKeyPem: '', notifyUrl: '', staticQrUrl: '' },
});
const wechatMpForm = ref<any>({
  isEnabled: true,
  mode: 'SIMULATED',
  config: { appId: '', appSecret: '', oauthScope: 'snsapi_base', autoLoginEnabled: true },
});
const miniappForm = ref<any>({
  isEnabled: true,
  mode: 'SIMULATED',
  config: {
    appId: '',
    appSecret: '',
    phoneQuickLoginEnabled: true,
    autoRegisterEnabled: true,
    defaultLevel: 'GOLD',
  },
});
const authPolicyForm = ref<any>({
  isEnabled: true,
  mode: 'PRODUCTION',
  config: {
    passwordLoginEnabled: true,
    smsQuickLoginEnabled: true,
    wechatMpAutoLoginEnabled: true,
    miniappQuickLoginEnabled: true,
    smsCodeTtlMinutes: 5,
    maxLoginFailCount: 5,
  },
});
const alipayForm = ref<any>({
  isEnabled: false,
  mode: 'SIMULATED',
  config: {
    appId: '',
    pid: '',
    signType: 'RSA2',
    gatewayUrl: 'https://openapi.alipay.com/gateway.do',
    appPrivateKey: '',
    alipayPublicKey: '',
    notifyUrl: '',
    staticQrUrl: '',
  },
});
const smsForm = ref<any>({
  isEnabled: false,
  mode: 'SIMULATED',
  config: {
    provider: 'SIMULATED',
    accessKeyId: '',
    accessKeySecret: '',
    sdkAppId: '',
    signName: '',
    region: 'cn-hangzhou',
    templates: {
      SMS_BOOKING_CONFIRMED: '',
      SMS_BOOKING_CANCELLED: '',
      SMS_WAITLIST_AVAILABLE: '',
      SMS_RECHARGE_SUCCESS: '',
      SMS_ORDER_PAID: '',
      SMS_ASSET_RECEIVED: '',
      SMS_VERIFY_CODE: '',
    },
  },
});

function syncGatewayForms(gws: any) {
  if (!gws) return;
  gatewayStates.value = gws;
  if (gws.WECHAT_PAY) {
    wechatForm.value = {
      isEnabled: Boolean(gws.WECHAT_PAY.isEnabled),
      mode: gws.WECHAT_PAY.mode || 'SIMULATED',
      config: { ...wechatForm.value.config, ...(gws.WECHAT_PAY.config || {}) },
    };
  }
  if (gws.WECHAT_MP) {
    wechatMpForm.value = {
      isEnabled: Boolean(gws.WECHAT_MP.isEnabled),
      mode: gws.WECHAT_MP.mode || 'SIMULATED',
      config: { ...wechatMpForm.value.config, ...(gws.WECHAT_MP.config || {}) },
    };
  }
  if (gws.WECHAT_MINIAPP) {
    miniappForm.value = {
      isEnabled: Boolean(gws.WECHAT_MINIAPP.isEnabled),
      mode: gws.WECHAT_MINIAPP.mode || 'SIMULATED',
      config: { ...miniappForm.value.config, ...(gws.WECHAT_MINIAPP.config || {}) },
    };
  }
  if (gws.AUTH_LOGIN_POLICY) {
    authPolicyForm.value = {
      isEnabled: Boolean(gws.AUTH_LOGIN_POLICY.isEnabled),
      mode: gws.AUTH_LOGIN_POLICY.mode || 'PRODUCTION',
      config: { ...authPolicyForm.value.config, ...(gws.AUTH_LOGIN_POLICY.config || {}) },
    };
  }
  if (gws.ALIPAY) {
    alipayForm.value = {
      isEnabled: Boolean(gws.ALIPAY.isEnabled),
      mode: gws.ALIPAY.mode || 'SIMULATED',
      config: { ...alipayForm.value.config, ...(gws.ALIPAY.config || {}) },
    };
  }
  if (gws.SMS_GATEWAY) {
    smsForm.value = {
      isEnabled: Boolean(gws.SMS_GATEWAY.isEnabled),
      mode: gws.SMS_GATEWAY.mode || 'SIMULATED',
      config: {
        ...smsForm.value.config,
        ...(gws.SMS_GATEWAY.config || {}),
        templates: {
          ...smsForm.value.config.templates,
          ...(gws.SMS_GATEWAY.config?.templates || {}),
        },
      },
    };
  }
}

function onAlipayModeChange(mode: string) {
  if (mode === 'SANDBOX') {
    alipayForm.value.config.gatewayUrl = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';
  } else if (mode === 'PRODUCTION') {
    alipayForm.value.config.gatewayUrl = 'https://openapi.alipay.com/gateway.do';
  }
}

type GatewayUiKey =
  | 'WECHAT_PAY'
  | 'ALIPAY'
  | 'SMS_GATEWAY'
  | 'WECHAT_MP'
  | 'WECHAT_MINIAPP'
  | 'AUTH_LOGIN_POLICY';

async function handleSaveGateway(key: GatewayUiKey) {
  try {
    const payload =
      key === 'WECHAT_PAY'
        ? wechatForm.value
        : key === 'ALIPAY'
        ? alipayForm.value
        : key === 'WECHAT_MP'
        ? wechatMpForm.value
        : key === 'WECHAT_MINIAPP'
        ? miniappForm.value
        : key === 'AUTH_LOGIN_POLICY'
        ? authPolicyForm.value
        : smsForm.value;
    const saved = await api.updateGatewayConfig(key, payload);
    syncGatewayForms({ ...gatewayStates.value, [key]: saved });
    ElMessage.success(`${key} 配置已加密保存（已记入安全审计日志）`);
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleValidateGateway(key: GatewayUiKey) {
  try {
    const res: any = await api.validateGatewayConfig(key);
    const detail = (res.checks || [])
      .map((c: any) => `${c.passed ? '✔' : '✘'} ${c.item}: ${c.detail}`)
      .join('；');
    if (res.ok) {
      ElMessage.success(`配置自检通过 (${res.mode})：${detail}`);
    } else {
      ElMessage.warning(`配置尚有未完善项：${detail}`);
    }
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function presetSvgUrl(type: 'crest' | 'seal') {
  if (type === 'crest') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="12" fill="#17130e" stroke="#c5a059" stroke-width="3"/><circle cx="40" cy="40" r="28" fill="none" stroke="#c5a059" stroke-width="1.5" stroke-dasharray="3 2"/><path d="M40 16 L58 40 L40 64 L22 40 Z" fill="none" stroke="#e4cc97" stroke-width="2"/><circle cx="40" cy="40" r="6" fill="#c5a059"/></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect x="4" y="4" width="72" height="72" rx="6" fill="#9e2a2b" stroke="#f4f0e6" stroke-width="2"/><rect x="10" y="10" width="60" height="60" fill="none" stroke="#f4f0e6" stroke-width="1.5"/><path d="M24 28 H56 M40 20 V60 M26 44 H54 M22 58 H58" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const isBuiltinSvg = computed(() => String(brandForm.value.logo_url || '').startsWith('data:image/svg+xml'));

const logoMode = computed(() => {
  const url = String(brandForm.value.logo_url || '');
  if (!url) return 'text';
  if (url === presetSvgUrl('crest')) return 'crest';
  if (url === presetSvgUrl('seal')) return 'seal';
  return 'custom';
});

function selectTextSeal() {
  brandForm.value.logo_url = '';
}

function applyPresetLogo(type: 'crest' | 'seal') {
  brandForm.value.logo_url = presetSvgUrl(type);
}

function switchToCustomUrl() {
  brandForm.value.logo_url = 'https://';
}

async function loadAll() {
  const [settings, rls, stf, gws] = await Promise.all([
    api.getClubSettings(),
    api.getRoles(),
    api.getStaffList(),
    api.getGatewayConfigs().catch(() => null),
  ]);
  if (settings && (settings as any).club_name) {
    brandForm.value = settings;
  }
  roles.value = rls as any;
  staffList.value = stf as any;
  syncGatewayForms(gws);
}

async function saveBrandSettings() {
  try {
    const updated = await api.updateClubSettings(brandForm.value);
    brandForm.value = updated;
    emit('refresh-settings');
    ElMessage.success('会所品牌、店名与 Logo 已更新并实时同步至管理后台与会员移动端！');
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function saveRolePermissions(row: any) {
  try {
    await api.updateRole(row.id, {
      role_name: row.role_name,
      description: row.description,
      permissions: row.permissions,
    });
    ElMessage.success(`「${row.role_name}」岗位权限已保存`);
    emit('refresh-roles');
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function submitNewStaff() {
  try {
    await api.createStaff(staffForm.value);
    ElMessage.success('新员工账号已开通');
    staffDialog.value = false;
    staffForm.value = { username: '', name: '', role: 'ACCOUNT_MANAGER', password: '' };
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function openEditStaff(row: any) {
  editStaffForm.value = {
    id: row.id,
    name: row.name,
    role: row.role,
    is_active: row.is_active === 1,
    newPassword: '',
  };
  editStaffDialog.value = true;
}

async function submitEditStaff() {
  try {
    await api.updateStaff(editStaffForm.value.id, editStaffForm.value);
    ElMessage.success('员工角色与状态已更新');
    editStaffDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

onMounted(loadAll);
</script>

<style scoped>
.form-group-title {
  font-family: var(--font-serif);
  font-size: 13px;
  font-weight: 600;
  color: #3a3126;
  padding-bottom: 6px;
  margin-bottom: 12px;
  border-bottom: 1px solid #ebe3d3;
  letter-spacing: 0.8px;
}

.logo-preset-btn {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 6px 10px;
  border-radius: 5px;
  border: 1px solid #dfd7c7;
  background: #f9f6ef;
  cursor: pointer;
  transition: all 0.15s;
}

.logo-preset-btn:hover {
  border-color: #c5a059;
}

.logo-preset-btn.active {
  border-color: #9a7838;
  background: #f3ead7;
  box-shadow: 0 0 0 1px rgba(154, 120, 56, 0.25);
}

.preset-thumb {
  width: 30px;
  height: 30px;
  border-radius: 4px;
  object-fit: cover;
  flex-shrink: 0;
}

.preset-thumb.text-seal {
  background: linear-gradient(145deg, #251e15, #14100b);
  border: 1px solid #c5a059;
  color: #e4cc97;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 700;
}

.preset-name {
  font-size: 12px;
  font-weight: 600;
  color: #2b241b;
  line-height: 1.25;
}

.preset-desc {
  font-size: 10.5px;
  color: #7d7365;
  line-height: 1.25;
}
</style>
