<template>
  <div class="mpos-shell">
    <!-- 紧凑顶部栏（适配手机小屏单行操作） -->
    <header class="mpos-header">
      <div class="mpos-header-left">
        <button
          v-if="canReturnAdmin"
          type="button"
          class="mpos-nav-btn"
          @click="$emit('back-admin')"
        >
          ← 后台
        </button>
        <div class="mpos-brand">
          <div class="mpos-title">
            {{ clubSettings?.club_name || '瀾庭' }} · 掌上收银
          </div>
        </div>
      </div>

      <div class="mpos-header-right">
        <div class="mpos-view-switch">
          <button
            type="button"
            class="mpos-switch-btn"
            :class="{ active: mobileSubPage === 'CASHIER' }"
            @click="mobileSubPage = 'CASHIER'"
          >
            收银
          </button>
          <button
            type="button"
            class="mpos-switch-btn"
            :class="{ active: mobileSubPage === 'RECORDS' }"
            @click="mobileSubPage = 'RECORDS'"
          >
            流水({{ recentOrders.length }})
          </button>
        </div>

        <span v-if="staff" class="mpos-staff-pill">{{ staff.name }}</span>
        <button type="button" class="mpos-nav-btn" @click="$emit('open-password')">改密</button>
        <button type="button" class="mpos-nav-btn danger" @click="$emit('logout')">退出</button>
      </div>
    </header>

    <!-- 主作业区 -->
    <main class="mpos-main" :class="{ 'has-bottom-bar': mobileSubPage === 'CASHIER' && mobileTab === 'BILL' && mobileCart.length > 0 }">
      <div class="mpos-grid">
        <section
          class="mpos-panel mpos-work-panel"
          :class="{ 'mpos-hide-mobile': mobileSubPage !== 'CASHIER' }"
        >
          <!-- 第一步：超紧凑贵宾识别区（选中会员后自动折叠为单行状态条，释放手机屏空间） -->
          <div class="mpos-card mpos-card-compact">
            <div v-if="scannedMember && !showLookupPanel && !cameraActive" class="mpos-member-strip">
              <div class="mpos-strip-left">
                <div class="mpos-strip-name-row">
                  <span class="mpos-member-name">{{ scannedMember.name }}</span>
                  <span class="seal-pill" style="font-size: 10px; padding: 1px 6px">
                    {{ scannedMember.level === 'BLACK' ? '黑金' : '金卡' }}
                  </span>
                  <span v-if="scanTokenInput" class="mpos-qr-ok-badge">动态码已核</span>
                </div>
                <div class="mpos-strip-nums">
                  <span>储值 <strong>¥{{ scannedMember.totalBalance.toLocaleString() }}</strong></span>
                  <span>积分 <strong>{{ scannedMember.pointsBalance.toLocaleString() }}</strong></span>
                  <span>授信 <strong>¥{{ scannedMember.creditAvailable.toLocaleString() }}</strong></span>
                </div>
              </div>
              <div class="mpos-strip-actions">
                <button type="button" class="mpos-mini-btn gold" @click="quickOpenScanner">
                  扫码
                </button>
                <button type="button" class="mpos-mini-btn" @click="showLookupPanel = true">
                  切换
                </button>
              </div>
            </div>

            <div v-else>
              <div class="mpos-card-head" style="margin-bottom: 8px">
                <span class="mpos-card-title">识别贵宾</span>
                <div style="display: flex; gap: 6px; align-items: center">
                  <el-button
                    size="small"
                    :type="cameraActive ? 'danger' : 'primary'"
                    @click="toggleCamera"
                  >
                    {{ cameraActive ? '关闭扫码' : '实时扫码' }}
                  </el-button>
                  <button
                    v-if="scannedMember"
                    type="button"
                    class="mpos-mini-btn"
                    @click="showLookupPanel = false; stopCamera()"
                  >
                    收起
                  </button>
                </div>
              </div>

              <!-- 连续视频流实时扫码框 -->
              <div v-if="cameraActive" class="mpos-camera-box" :class="{ 'hit-success': scanHitSuccess }">
                <video ref="videoRef" autoplay playsinline webkit-playsinline muted class="mpos-camera-video" />
                <div class="mpos-camera-top-bar">
                  <span class="mpos-camera-badge">
                    {{
                      scanHitSuccess
                        ? (scanTargetMode === 'AUTH_CODE' ? '已读取付款码' : '已读取会员码')
                        : (scanTargetMode === 'AUTH_CODE' ? '扫描贵宾付款码…' : '实时连续扫描中…')
                    }}
                  </span>
                  <div style="display: flex; gap: 6px">
                    <button
                      v-if="torchSupported"
                      type="button"
                      class="mpos-camera-tool-btn"
                      :class="{ active: torchOn }"
                      @click="toggleTorch"
                    >
                      {{ torchOn ? '关灯' : '补光' }}
                    </button>
                    <button type="button" class="mpos-camera-tool-btn" @click="switchCameraFacing">
                      切镜头
                    </button>
                  </div>
                </div>

                <div class="mpos-scan-reticle">
                  <span class="corner tl" />
                  <span class="corner tr" />
                  <span class="corner bl" />
                  <span class="corner br" />
                  <div class="mpos-scan-line" />
                </div>

                <div class="mpos-camera-tip">
                  {{ scanTargetMode === 'AUTH_CODE' ? '请扫描贵宾微信 / 支付宝付款码（二维码或条码）' : '将动态会员码置于框内，自动读取' }}
                </div>
              </div>

              <div v-if="!isSecureOrigin" class="mpos-https-alert">
                <div style="flex: 1">
                  实时摄像头需 <strong>HTTPS (:8443)</strong> 访问，或使用外接蓝牙/USB扫码枪。
                </div>
                <el-button v-if="canSwitchHttpsPort" size="small" type="warning" plain @click="redirectToHttps">
                  HTTPS
                </el-button>
              </div>

              <!-- 单行合一检索栏（自动兼容动态码 MC:... 与手机号/姓名/VIP号） -->
              <div class="mpos-input-row" style="margin-bottom: 0">
                <el-input
                  v-model="unifiedLookupInput"
                  placeholder="扫入 MC:... 动态码，或输手机号/姓名/VIP号"
                  clearable
                  @keyup.enter="handleUnifiedLookup"
                />
                <el-button type="primary" @click="handleUnifiedLookup">识别</el-button>
              </div>
            </div>

            <!-- 若已识别会员存在待核销预订（私宴/茶室/棋牌包房），提供一键计入房费 -->
            <div v-if="scannedMember?.confirmedBookings?.length && mobileTab === 'BILL'" class="mpos-booking-chips">
              <div
                v-for="bk in scannedMember.confirmedBookings"
                :key="bk.id"
                class="mpos-booking-chip"
                @click="addBookingRoomFee(bk)"
              >
                <div class="mpos-bk-left">
                  <span class="mpos-bk-tag">待核预订</span>
                  <span class="mpos-bk-title">{{ bk.venue_name }} ({{ bk.booking_date }})</span>
                </div>
                <span class="mpos-bk-cta">
                  {{ Number(bk.package_price || 0) > 0 ? `+¥${bk.package_price}` : '+ 结算席费' }}
                  <small v-if="bk.deposit_status === 'FROZEN' && bk.deposit_amount > 0">· 抵定¥{{ bk.deposit_amount }}</small>
                </span>
              </div>
            </div>
          </div>

          <!-- 模式切换 -->
          <div class="mpos-mode-tabs">
            <button
              type="button"
              class="mpos-mode-btn"
              :class="{ active: mobileTab === 'BILL' }"
              @click="mobileTab = 'BILL'"
            >
              点单收银
            </button>
            <button
              type="button"
              class="mpos-mode-btn"
              :class="{ active: mobileTab === 'DEPOSIT' }"
              @click="mobileTab = 'DEPOSIT'"
            >
              扫码储值入金
            </button>
          </div>

          <!-- 模式 A：极简紧凑点单收银 -->
          <div v-if="mobileTab === 'BILL'" class="mpos-card mpos-card-compact">
            <div class="mpos-toolbar">
              <el-radio-group v-model="mobileOrderType" size="small">
                <el-radio-button value="POS_CONSUME">常规收银</el-radio-button>
                <el-radio-button value="POINTS_EXCHANGE">积分兑礼</el-radio-button>
              </el-radio-group>

              <button
                type="button"
                class="mpos-special-trigger"
                @click="openSpecialServiceModal()"
              >
                + 餐饮 / 茶室 / 棋牌
              </button>
            </div>

            <!-- 分类快捷筛选胶囊 -->
            <div class="mpos-cat-scroll">
              <button
                v-for="cat in categoryTabs"
                :key="cat.key"
                type="button"
                class="mpos-cat-pill"
                :class="{ active: activeCatFilter === cat.key }"
                @click="activeCatFilter = cat.key"
              >
                {{ cat.label }}
              </button>
            </div>

            <!-- 若当前筛选为 餐饮/茶室/棋牌，顶部提供便捷自定义金额记账条 -->
            <div
              v-if="['DINING', 'TEAROOM', 'MAHJONG'].includes(activeCatFilter)"
              class="mpos-quick-service-banner"
              @click="openSpecialServiceModal(activeCatFilter as any)"
            >
              <span>按实际账单金额直接开单（{{ categoryNameMap[activeCatFilter] }} / 包房消费）</span>
              <strong>自定义金额 →</strong>
            </div>

            <!-- 极简商品网格（仅显示品名 + 价格 + 已选角标，不展示冗长详情） -->
            <div v-if="filteredMobileProducts.length" class="mpos-product-grid">
              <div
                v-for="p in filteredMobileProducts"
                :key="p.id"
                class="mpos-product-item"
                :class="{ selected: getCartQtyForProduct(p.id) > 0 }"
                @click="addMobileCart(p)"
              >
                <span v-if="getCartQtyForProduct(p.id) > 0" class="mpos-item-badge">
                  ×{{ getCartQtyForProduct(p.id) }}
                </span>
                <div class="mpos-product-name">{{ p.name }}</div>
                <div class="mpos-product-bottom">
                  <span class="mpos-product-price">
                    {{ mobileOrderType === 'POINTS_EXCHANGE' ? `${p.points_price}分` : `¥${Number(p.price).toLocaleString()}` }}
                  </span>
                </div>
              </div>
            </div>
            <div v-else class="mpos-empty-orders" style="padding: 18px 0">
              当前分类暂无预设商品，可直接点击上方“+ 餐饮 / 茶室 / 棋牌”按实结金额开单
            </div>

            <!-- 桌面宽屏下保留内联结算按钮提示；移动端固定底部悬浮结算条 -->
            <div v-if="pendingVerifId" class="mpos-pending-alert">
              已向贵宾手机推送扣款授权弹窗 (#{{ pendingVerifId }})，等待贵宾输入密码确认...
            </div>
          </div>

          <!-- 模式 B：手机扫码储值入金 -->
          <div v-else class="mpos-card mpos-card-compact">
            <div class="mpos-field-label" style="margin-bottom: 8px">选择储值活动档位：</div>
            <div class="mpos-campaign-grid">
              <div
                v-for="camp in rechargeCampaigns"
                :key="camp.id"
                class="mpos-campaign-item"
                :class="{ active: depositForm.campaignId === camp.id }"
                @click="selectDepositCampaign(camp)"
              >
                <div class="mpos-campaign-top">
                  <span class="mpos-campaign-title">{{ camp.title }}</span>
                  <span class="mpos-campaign-amt">¥{{ Number(camp.threshold_amount).toLocaleString() }}</span>
                </div>
                <div class="mpos-campaign-gift">
                  赠 ¥{{ camp.bonus_cash }}
                  <span v-if="camp.bonus_points > 0"> · {{ camp.bonus_points }}分</span>
                  <span v-if="camp.gift_name"> · {{ camp.gift_name }}×{{ camp.gift_qty }}</span>
                </div>
              </div>
            </div>

            <div style="margin-bottom: 10px">
              <div class="mpos-field-label">入金金额 (CNY)</div>
              <el-input-number v-model="depositForm.principalAmount" :min="100" :step="5000" style="width: 100%" />
            </div>

            <div style="margin-bottom: 12px">
              <div class="mpos-field-label">收款方式</div>
              <el-radio-group v-model="depositForm.paymentChannel" size="small">
                <el-radio-button value="WECHAT">微信</el-radio-button>
                <el-radio-button value="ALIPAY">支付宝</el-radio-button>
                <el-radio-button value="POS">银联POS</el-radio-button>
              </el-radio-group>
            </div>

            <el-button
              type="primary"
              class="mpos-submit-btn"
              :loading="submittingDeposit"
              :disabled="!scannedMember || submittingDeposit"
              @click="submitMobileDeposit"
            >
              确认入金 ¥{{ Number(depositForm.principalAmount).toLocaleString() }}
            </el-button>
          </div>
        </section>

        <!-- 近期收银交割记录（手机端顶栏切换查看，宽屏并列右侧） -->
        <section
          class="mpos-panel mpos-records-panel"
          :class="{ 'mpos-hide-mobile': mobileSubPage !== 'RECORDS' }"
        >
          <div class="mpos-card mpos-card-compact" style="height: 100%">
            <div class="mpos-card-head">
              <span class="mpos-card-title">近期收银流水</span>
              <el-button size="small" plain @click="loadAll">刷新</el-button>
            </div>

            <div v-if="!recentOrders.length" class="mpos-empty-orders">暂无收银记录</div>

            <div v-else class="mpos-order-list">
              <div v-for="ord in recentOrders" :key="ord.id || ord.order_no" class="mpos-order-card">
                <div class="mpos-order-head">
                  <span class="mpos-order-no">{{ ord.order_no }}</span>
                  <span class="mpos-order-status" :class="{ paid: ord.pay_status === 'PAID' }">
                    {{ ord.pay_status }}
                  </span>
                </div>
                <div class="mpos-order-mid">
                  <span class="mpos-order-member">{{ ord.member_name || '贵宾' }}</span>
                  <span class="mpos-order-amt">¥{{ Number(ord.total_amount || 0).toLocaleString() }}</span>
                </div>
                <div class="mpos-order-items">
                  <span v-for="it in ord.items || []" :key="it.id" class="mpos-order-item-tag">
                    {{ it.product_name }}×{{ it.quantity }}
                  </span>
                </div>
                <div class="mpos-order-time">{{ ord.created_at }}</div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>

    <!-- 底部悬浮已选账单与快速去结算栏 -->
    <div
      v-if="mobileSubPage === 'CASHIER' && mobileTab === 'BILL' && mobileCart.length > 0"
      class="mpos-sticky-bar"
    >
      <div class="mpos-sticky-info" @click="showCheckoutSheet = true">
        <div class="mpos-sticky-count">
          已选 <strong>{{ mobileTotalQty }}</strong> 项 · 明细 ▲
        </div>
        <div class="mpos-sticky-price">
          {{ mobileOrderType === 'POINTS_EXCHANGE' ? `${mobilePointsTotal} 积分` : `¥${mobilePayableAmount.toLocaleString()}` }}
        </div>
      </div>
      <div class="mpos-sticky-btns">
        <button type="button" class="mpos-clear-btn" @click="mobileCart = []">清空</button>
        <button type="button" class="mpos-go-pay-btn" @click="showCheckoutSheet = true">
          去结算 →
        </button>
      </div>
    </div>

    <!-- 弹窗 A：餐饮 / 茶室 / 棋牌室 特殊消费快捷开单 -->
    <div v-if="showSpecialModal" class="mpos-sheet-mask" @click.self="showSpecialModal = false">
      <div class="mpos-sheet-panel">
        <div class="mpos-sheet-head">
          <span class="mpos-card-title">特殊服务收银（餐饮 / 茶室 / 棋牌）</span>
          <button type="button" class="mpos-mini-btn" @click="showSpecialModal = false">✕</button>
        </div>

        <div class="mpos-special-cats">
          <button
            v-for="sc in specialServiceCategories"
            :key="sc.key"
            type="button"
            class="mpos-special-cat-btn"
            :class="{ active: specialForm.serviceCategory === sc.key }"
            @click="selectSpecialCategory(sc.key)"
          >
            {{ sc.label }}
          </button>
        </div>

        <!-- 房间 / 快捷项目预设标签 -->
        <div class="mpos-field-label">快捷点选包厢或服务项</div>
        <div class="mpos-preset-tags">
          <button
            v-for="v in venueSpecialPresets"
            :key="v.key"
            type="button"
            class="mpos-preset-tag"
            @click="applySpecialPreset(v)"
          >
            {{ v.label }}
          </button>
        </div>

        <div class="mpos-special-form">
          <div style="margin-bottom: 10px">
            <div class="mpos-field-label">消费摘要名称</div>
            <input
              v-model="specialForm.customName"
              class="mpos-native-input"
              placeholder="如：「澜庭」1号厅私房晚宴 / 茶室2小时"
            />
          </div>

          <div class="mpos-special-row">
            <div style="flex: 1.4">
              <div class="mpos-field-label">结算金额 (¥)</div>
              <input
                v-model.number="specialForm.customPrice"
                type="number"
                inputmode="decimal"
                min="1"
                class="mpos-native-input"
                placeholder="输入金额"
              />
            </div>
            <div style="flex: 1">
              <div class="mpos-field-label">数量 / 时长</div>
              <div class="mpos-qty-ctrl" style="width: 100%; height: 40px; justify-content: space-between">
                <button
                  type="button"
                  class="mpos-qty-btn"
                  style="width: 36px; height: 100%"
                  @click="specialForm.quantity = Math.max(1, specialForm.quantity - 1)"
                >
                  -
                </button>
                <span class="mpos-qty-val">{{ specialForm.quantity }}</span>
                <button
                  type="button"
                  class="mpos-qty-btn"
                  style="width: 36px; height: 100%"
                  @click="specialForm.quantity += 1"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <button type="button" class="mpos-go-pay-btn" style="width: 100%; margin-top: 12px; height: 42px" @click="confirmAddSpecialItem">
            加入账单 (¥{{ (Number(specialForm.customPrice || 0) * Number(specialForm.quantity || 1)).toLocaleString() }})
          </button>
        </div>
      </div>
    </div>

    <!-- 弹窗 B：底部抽屉式收银结算确认台 -->
    <div
      v-if="showCheckoutSheet && !activeScanPay && !(cameraActive && scanTargetMode === 'AUTH_CODE')"
      class="mpos-sheet-mask"
      @click.self="showCheckoutSheet = false"
    >
      <div class="mpos-sheet-panel">
        <div class="mpos-sheet-head">
          <span class="mpos-card-title">账单核对与结算</span>
          <button type="button" class="mpos-mini-btn" @click="showCheckoutSheet = false">✕</button>
        </div>

        <!-- 已选清单列表 -->
        <div class="mpos-cart-box">
          <div v-for="(item, idx) in mobileCart" :key="item.cartKey" class="mpos-cart-row">
            <div style="flex: 1; min-width: 0">
              <div class="mpos-cart-name">{{ item.name }}</div>
              <div v-if="item.supportCustody || item.serviceCategory" class="mpos-cart-subnote">
                <span v-if="item.serviceCategory" class="mpos-cat-micro">{{ categoryNameMap[item.serviceCategory] }}</span>
                <button
                  v-if="item.supportCustody"
                  type="button"
                  class="mpos-custody-toggle"
                  @click="toggleItemConsumeMode(idx)"
                >
                  {{ item.consumeMode === 'INTO_CUSTODY' ? '存入私藏' : '当场/提货' }}
                </button>
              </div>
            </div>

            <div class="mpos-cart-actions">
              <div class="mpos-qty-ctrl">
                <button type="button" class="mpos-qty-btn" @click="changeMobileQty(idx, -1)">-</button>
                <span class="mpos-qty-val">{{ item.quantity }}</span>
                <button type="button" class="mpos-qty-btn" @click="changeMobileQty(idx, 1)">+</button>
              </div>
              <span class="mpos-cart-sub">
                {{
                  mobileOrderType === 'POINTS_EXCHANGE'
                    ? `${(item.pointsPrice || 0) * item.quantity}分`
                    : `¥${(item.price * item.quantity).toLocaleString()}`
                }}
              </span>
              <button type="button" class="mpos-remove-btn" @click="mobileCart.splice(idx, 1)">删</button>
            </div>
          </div>

          <div
            v-if="mobileOrderType === 'POS_CONSUME' && scannedMember?.confirmedBookings?.length"
            class="mpos-cart-extra"
          >
            <div class="mpos-field-label">核销预订冻结定金</div>
            <el-select v-model="mobileBookingId" clearable placeholder="不关联预订定金" size="small" style="width: 100%">
              <el-option
                v-for="bk in scannedMember.confirmedBookings"
                :key="bk.id"
                :label="`${bk.booking_date} ${bk.time_slot === 'LUNCH' ? '午席' : '晚席'} · ${bk.venue_name} (定¥${bk.deposit_amount})`"
                :value="bk.id"
              />
            </el-select>
          </div>

          <div
            v-if="mobileOrderType === 'POS_CONSUME' && scannedMember && Number(pointsRule.points_to_rmb_rate) > 0"
            class="mpos-cart-points"
          >
            <span class="mpos-field-label" style="margin-bottom: 0">
              积分抵现 (余{{ scannedMember.pointsBalance || 0 }} · 1分=¥{{ pointsRule.points_to_rmb_rate }})
            </span>
            <el-input-number v-model="mobilePointsToUse" :min="0" :max="scannedMember.pointsBalance || 0" :step="10" size="small" style="width: 110px" />
          </div>

          <div v-if="mobilePreview && mobileOrderType === 'POS_CONSUME'" class="mpos-preview-line">
            <span>定金抵 ¥{{ mobilePreview.depositAppliedAmount || 0 }} · 积分抵 ¥{{ mobilePreview.pointsDeductAmount || 0 }}</span>
            <span v-if="mobilePreview.depositRefundAmount > 0" style="color: #6cc48c">
              退余定 ¥{{ mobilePreview.depositRefundAmount }}
            </span>
          </div>

          <div class="mpos-total-row">
            <span class="mpos-field-label" style="margin-bottom: 0">
              {{ mobileOrderType === 'POINTS_EXCHANGE' ? '消耗积分' : '应收净额' }}
            </span>
            <span class="mpos-total-val">
              {{
                mobileOrderType === 'POINTS_EXCHANGE'
                  ? `${mobilePointsTotal} 积分`
                  : `¥${mobilePayableAmount.toLocaleString()}`
              }}
            </span>
          </div>
        </div>

        <div v-if="mobileOrderType === 'POS_CONSUME'" style="margin-bottom: 10px">
          <div class="mpos-field-label">结算方式</div>
          <div class="mpos-pay-grid">
            <button
              v-for="ch in payChannels"
              :key="ch.key"
              type="button"
              class="mpos-pay-btn"
              :class="{ active: mobilePayChannel === ch.key }"
              @click="mobilePayChannel = ch.key"
            >
              {{ ch.label }}
            </button>
          </div>
        </div>

        <!-- 储值余额 / 贵宾挂账 / 积分兑领 需扫动态码并二次核验密码 -->
        <div v-if="requiresDynamicCodeVerify" style="margin-bottom: 10px">
          <div v-if="!scanTokenInput" class="mpos-need-qr-box">
            <span>储值/挂账/兑礼须扫描会员60秒动态码核验</span>
            <button
              type="button"
              class="mpos-mini-btn gold"
              @click="showCheckoutSheet = false; quickOpenScanner()"
            >
              打开扫码
            </button>
          </div>

          <div class="mpos-field-label" style="margin-top: 8px">二次密码核验</div>
          <el-radio-group v-model="verifyMode" size="small" style="margin-bottom: 8px">
            <el-radio-button value="MOBILE_POPUP">推送会员手机输密</el-radio-button>
            <el-radio-button value="POS_KEYPAD">当面输入6位密码</el-radio-button>
          </el-radio-group>

          <input
            v-if="verifyMode === 'POS_KEYPAD'"
            v-model="keypadPwd"
            type="password"
            inputmode="numeric"
            maxlength="6"
            autocomplete="off"
            class="mpos-native-input"
            placeholder="请贵宾输入6位支付密码"
          />
        </div>

        <div v-else-if="!scannedMember" class="mpos-need-qr-box" style="margin-bottom: 10px">
          <span>请先扫描或查找确定买单贵宾身份</span>
          <button
            type="button"
            class="mpos-mini-btn gold"
            @click="showCheckoutSheet = false; showLookupPanel = true"
          >
            定位会员
          </button>
        </div>

        <el-button
          type="primary"
          class="mpos-submit-btn"
          :loading="submittingBill"
          :disabled="!canSubmitBill || submittingBill"
          @click="submitMobileBill"
        >
          {{
            mobileOrderType === 'POINTS_EXCHANGE'
              ? `确认积分兑换 (${mobilePointsTotal} 分)`
              : `确认收银 (¥${mobilePayableAmount.toLocaleString()})`
          }}
        </el-button>

        <div v-if="pendingVerifId" class="mpos-pending-alert">
          已向贵宾手机推送扣款授权弹窗 (#{{ pendingVerifId }})，等待贵宾输入密码确认...
        </div>
      </div>
    </div>

    <!-- 弹窗 C：微信 / 支付宝扫码收银台（主扫二维码 + 被扫付款码） -->
    <div
      v-if="activeScanPay && !(cameraActive && scanTargetMode === 'AUTH_CODE')"
      class="mpos-sheet-mask"
    >
      <div class="mpos-sheet-panel mpos-scanpay-panel">
        <div class="mpos-sheet-head">
          <div style="display: flex; align-items: center; gap: 8px">
            <span class="mpos-card-title">
              {{ activeScanPay.payChannel === 'WECHAT' ? '微信扫码收款' : '支付宝扫码收款' }}
            </span>
            <span class="mpos-scanpay-badge" :class="activeScanPay.isLiveGateway ? 'live' : 'sim'">
              {{
                activeScanPay.isLiveGateway
                  ? '实名网关'
                  : (activeScanPay.usingStaticQr ? '门店收款码' : '模拟收银')
              }}
            </span>
          </div>
          <button type="button" class="mpos-mini-btn" @click="cancelCurrentScanPay">取消</button>
        </div>

        <div class="mpos-scanpay-amount-box">
          <div class="mpos-scanpay-meta">
            {{ activeScanPay.memberName }} · {{ activeScanPay.subject }}
          </div>
          <div class="mpos-scanpay-money">¥{{ Number(activeScanPay.amount || 0).toLocaleString() }}</div>
          <div class="mpos-scanpay-orderno">支付流水号：{{ activeScanPay.payOrderNo }}</div>
        </div>

        <div class="mpos-scanpay-tabs">
          <button
            type="button"
            class="mpos-scanpay-tab"
            :class="{ active: scanPayTab === 'NATIVE_QR' }"
            @click="scanPayTab = 'NATIVE_QR'"
          >
            出示收款码（主扫）
          </button>
          <button
            type="button"
            class="mpos-scanpay-tab"
            :class="{ active: scanPayTab === 'AUTH_CODE' }"
            @click="scanPayTab = 'AUTH_CODE'"
          >
            扫贵宾付款码（被扫）
          </button>
        </div>

        <div v-if="scanPayTab === 'NATIVE_QR'" class="mpos-scanpay-qr-area">
          <div class="mpos-scanpay-qr-frame">
            <img :src="activeScanPay.qrDataUrl" alt="收款二维码" class="mpos-scanpay-qr-img" />
          </div>
          <div class="mpos-scanpay-hint">
            <template v-if="activeScanPay.isLiveGateway && !activeScanPay.confirmRequired">
              请贵宾打开{{ activeScanPay.payChannel === 'WECHAT' ? '微信' : '支付宝' }}扫一扫完成付款，系统每 2 秒自动同步入账状态…
            </template>
            <template v-else-if="activeScanPay.usingStaticQr">
              已展示门店静态收款码，请核对贵宾{{ activeScanPay.payChannel === 'WECHAT' ? '微信' : '支付宝' }}到账 ¥{{ Number(activeScanPay.amount || 0).toLocaleString() }} 后确认入账
            </template>
            <template v-else>
              当前为模拟网关（未配置商户密钥），可在系统内直接核销体验完整闭环，或前往【系统配置 → 第三方接口】开启商户直连
            </template>
          </div>
          <el-button
            v-if="activeScanPay.confirmRequired"
            type="primary"
            class="mpos-submit-btn"
            :loading="confirmingScanPay"
            @click="confirmCurrentScanPay"
          >
            已核实收款 · 确认核销入账
          </el-button>
        </div>

        <div v-else class="mpos-scanpay-auth-area">
          <div class="mpos-field-label">贵宾微信 / 支付宝付款码数字（或用扫码枪/摄像头扫入）</div>
          <div style="display: flex; gap: 6px; margin-bottom: 10px">
            <input
              v-model="authCodeInput"
              type="text"
              inputmode="numeric"
              class="mpos-native-input"
              style="flex: 1"
              placeholder="18位微信码(10-15开头) 或 支付宝付款码(25-30开头)"
              @keyup.enter="submitAuthCodePay"
            />
            <button type="button" class="mpos-mini-btn gold" @click="startAuthCodeCameraScan">
              摄像头扫
            </button>
          </div>
          <el-button
            type="primary"
            class="mpos-submit-btn"
            :loading="confirmingScanPay"
            :disabled="!authCodeInput.trim()"
            @click="submitAuthCodePay"
          >
            发起{{ activeScanPay.payChannel === 'WECHAT' ? '微信' : '支付宝' }}扣款 (¥{{ Number(activeScanPay.amount || 0).toLocaleString() }})
          </el-button>
        </div>

        <button type="button" class="mpos-scanpay-cancel-btn" @click="cancelCurrentScanPay">
          取消本次扫码收款
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import jsQR from 'jsqr';
import { api } from '../api';

defineProps<{
  staff?: any;
  clubSettings?: any;
  canReturnAdmin?: boolean;
}>();

defineEmits<{
  (e: 'back-admin'): void;
  (e: 'open-password'): void;
  (e: 'logout'): void;
}>();

const mobileSubPage = ref<'CASHIER' | 'RECORDS'>('CASHIER');
const members = ref<any[]>([]);
const products = ref<any[]>([]);
const venues = ref<any[]>([]);
const campaigns = ref<any[]>([]);
const recentOrders = ref<any[]>([]);
const pointsRule = ref<any>({ points_to_rmb_rate: 0.1, max_deduct_percent: 0.3 });

const scanTokenInput = ref('');
const unifiedLookupInput = ref('');
const showLookupPanel = ref(true);
const scannedMember = ref<any>(null);
const mobileTab = ref<'BILL' | 'DEPOSIT'>('BILL');

// 实时连续扫码器（视频流毫秒级自动检测 + 硬件扫码枪捕获）
const cameraActive = ref(false);
const scanHitSuccess = ref(false);
const torchSupported = ref(false);
const torchOn = ref(false);
const facingMode = ref<'environment' | 'user'>('environment');
const videoRef = ref<HTMLVideoElement | null>(null);
const barcodeSupported = typeof window !== 'undefined' && 'BarcodeDetector' in window;
const isSecureOrigin = typeof window !== 'undefined' ? window.isSecureContext : true;
const canSwitchHttpsPort = computed(
  () => typeof window !== 'undefined' && window.location.protocol === 'http:' && window.location.port !== '5173'
);
let mediaStream: MediaStream | null = null;
let scanRafId: number | null = null;
let lastDecodeTs = 0;
let scanCycleCount = 0;
let isDecodingFrame = false;
let offscreenCanvas: HTMLCanvasElement | null = null;
let hwBuffer = '';
let hwLastKeyTime = 0;

// 手机点单收银（紧凑分类 + 特殊消费开单 + 底部抽屉结算）
const mobileOrderType = ref<'POS_CONSUME' | 'POINTS_EXCHANGE'>('POS_CONSUME');
const mobilePayChannel = ref<'BALANCE' | 'CREDIT_TAB' | 'WECHAT' | 'ALIPAY'>('BALANCE');
const mobileBookingId = ref<number | undefined>(undefined);
const mobilePointsToUse = ref(0);
const mobilePreview = ref<any>(null);
const mobileCart = ref<any[]>([]);
const activeCatFilter = ref<string>('ALL');
const showCheckoutSheet = ref(false);
const showSpecialModal = ref(false);
const verifyMode = ref<'MOBILE_POPUP' | 'POS_KEYPAD'>('MOBILE_POPUP');
const keypadPwd = ref('');
const pendingVerifId = ref<number | null>(null);
const activeScanPay = ref<any>(null);
const scanPayTab = ref<'NATIVE_QR' | 'AUTH_CODE'>('NATIVE_QR');
const authCodeInput = ref('');
const confirmingScanPay = ref(false);
const scanTargetMode = ref<'MEMBER' | 'AUTH_CODE'>('MEMBER');
const submittingBill = ref(false);
const submittingDeposit = ref(false);
let pollTimer: any = null;
let scanPayPollTimer: any = null;

const productCategories = ref<any[]>([]);

const categoryTabs = computed(() => {
  const base = [{ key: 'ALL', label: '全部' }];
  if (productCategories.value.length > 0) {
    return [
      ...base,
      ...productCategories.value.map((c) => ({
        key: c.code,
        label: c.short_name || c.name,
      })),
    ];
  }
  return [
    ...base,
    { key: 'DINING', label: '餐饮' },
    { key: 'TEAROOM', label: '茶室' },
    { key: 'MAHJONG', label: '棋牌' },
    { key: 'CIGAR', label: '雪茄' },
    { key: 'WINE', label: '佳酿' },
    { key: 'TEA', label: '名茶' },
    { key: 'GIFT', label: '雅礼' },
  ];
});

const categoryNameMap = computed<Record<string, string>>(() => {
  const m: Record<string, string> = {
    ALL: '全部',
    DINING: '私房餐饮',
    TEAROOM: '茶室雅叙',
    MAHJONG: '棋牌包厢',
    CIGAR: '雪茄',
    WINE: '佳酿',
    TEA: '名茶',
    GIFT: '雅礼',
    SERVICE: '专属服务',
  };
  for (const c of productCategories.value) {
    m[c.code] = c.name;
  }
  return m;
});

const specialServiceCategories = [
  { key: 'DINING' as const, label: '私房餐饮' },
  { key: 'TEAROOM' as const, label: '茶室雅叙' },
  { key: 'MAHJONG' as const, label: '棋牌包厢' },
];

const payChannels = [
  { key: 'BALANCE' as const, label: '储值余额' },
  { key: 'CREDIT_TAB' as const, label: '贵宾挂账' },
  { key: 'WECHAT' as const, label: '微信' },
  { key: 'ALIPAY' as const, label: '支付宝' },
];

const specialForm = ref<{
  serviceCategory: 'DINING' | 'TEAROOM' | 'MAHJONG';
  customName: string;
  customPrice: number;
  quantity: number;
}>({
  serviceCategory: 'DINING',
  customName: '私房定制餐饮结算',
  customPrice: 2800,
  quantity: 1,
});

// 手机扫码入金
const depositForm = ref({
  campaignId: undefined as number | undefined,
  principalAmount: 30000,
  paymentChannel: 'WECHAT',
});

const displayMobileProducts = computed(() =>
  mobileOrderType.value === 'POINTS_EXCHANGE'
    ? products.value.filter((p) => Number(p.points_price) > 0)
    : products.value
);

const filteredMobileProducts = computed(() => {
  const list = displayMobileProducts.value;
  if (activeCatFilter.value === 'ALL') return list;
  return list.filter((p) => p.category === activeCatFilter.value);
});

const venueSpecialPresets = computed(() => {
  const cat = specialForm.value.serviceCategory;
  const presets: Array<{ key: string; label: string; name: string; price: number }> = [];

  for (const v of venues.value) {
    if (cat === 'DINING' && v.has_dining_table === 1) {
      presets.push({
        key: `v-${v.id}`,
        label: `${v.name}${v.package_price > 0 ? ` ¥${v.package_price}` : ''}`,
        name: `${v.name} · 私房餐饮`,
        price: Number(v.package_price || 2800),
      });
    } else if (cat === 'MAHJONG' && v.has_mahjong_table === 1) {
      presets.push({
        key: `v-${v.id}`,
        label: `${v.name}${v.package_price > 0 ? ` ¥${v.package_price}` : ''}`,
        name: `${v.name} · 棋牌房费`,
        price: Number(v.package_price || 880),
      });
    } else if (cat === 'TEAROOM') {
      presets.push({
        key: `v-${v.id}`,
        label: `${v.name}`,
        name: `${v.name} · 茶室茶叙`,
        price: Number(v.package_price > 0 ? Math.min(Number(v.package_price), 880) : 580),
      });
    }
  }

  if (cat === 'DINING') {
    presets.push(
      { key: 'd-1', label: '定制私房餐 ¥2800', name: '私房定制餐饮结算', price: 2800 },
      { key: 'd-2', label: '包厢加菜 ¥680', name: '包厢加菜/茶水费', price: 680 },
      { key: 'd-3', label: '酒水开瓶 ¥300', name: '侍酒开瓶服务费', price: 300 }
    );
  } else if (cat === 'TEAROOM') {
    presets.push(
      { key: 't-1', label: '茶室雅座2H ¥580', name: '私密茶室雅座 (2小时)', price: 580 },
      { key: 't-2', label: '茶室续时1H ¥280', name: '茶室超时续时 (1小时)', price: 280 },
      { key: 't-3', label: '功夫茶叙 ¥380', name: '执事功夫茶叙茶水费', price: 380 }
    );
  } else if (cat === 'MAHJONG') {
    presets.push(
      { key: 'm-1', label: '棋牌半日场 ¥880', name: '独立棋牌包厢半日场', price: 880 },
      { key: 'm-2', label: '棋牌加时1H ¥260', name: '棋牌室包厢加时 (1小时)', price: 260 },
      { key: 'm-3', label: '茶水小食 ¥200', name: '棋牌房茶水小食费', price: 200 }
    );
  }
  return presets;
});

const rechargeCampaigns = computed(() =>
  campaigns.value.filter((c) => c.campaign_type === 'RECHARGE_PROMO' && c.is_active === 1)
);

const mobileTotalQty = computed(() =>
  mobileCart.value.reduce((sum, it) => sum + Number(it.quantity || 0), 0)
);

const mobileTotal = computed(() =>
  mobileCart.value.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 0), 0)
);

const mobilePointsTotal = computed(() =>
  mobileCart.value.reduce((sum, it) => sum + (Number(it.pointsPrice) || 0) * Number(it.quantity || 0), 0)
);

const mobilePayableAmount = computed(() => {
  if (mobilePreview.value && mobileOrderType.value === 'POS_CONSUME') {
    return Number(mobilePreview.value.payableAmount ?? mobileTotal.value);
  }
  return mobileTotal.value;
});

const requiresDynamicCodeVerify = computed(() => {
  if (mobileOrderType.value === 'POINTS_EXCHANGE') return true;
  return mobilePayChannel.value === 'BALANCE' || mobilePayChannel.value === 'CREDIT_TAB';
});

const canSubmitBill = computed(() => {
  if (!mobileCart.value.length) return false;
  if (requiresDynamicCodeVerify.value) {
    return Boolean(scanTokenInput.value.trim());
  }
  return Boolean(scannedMember.value?.memberId || scanTokenInput.value.trim());
});

function buildOrderItemsPayload() {
  return mobileCart.value.map((x) => ({
    productId: x.productId || undefined,
    serviceCategory: x.serviceCategory || undefined,
    customName: x.customName || undefined,
    customPrice: x.customPrice !== undefined ? Number(x.customPrice) : undefined,
    quantity: Number(x.quantity),
    consumeMode: x.consumeMode || 'IN_STORE',
  }));
}

async function refreshMobilePreview() {
  if (!scannedMember.value?.memberId || mobileCart.value.length === 0) {
    mobilePreview.value = null;
    return;
  }
  try {
    mobilePreview.value = await api.previewOrder({
      memberId: scannedMember.value.memberId,
      orderType: mobileOrderType.value,
      pointsToUse: mobileOrderType.value === 'POS_CONSUME' ? mobilePointsToUse.value : 0,
      bookingId: mobileOrderType.value === 'POS_CONSUME' ? mobileBookingId.value : undefined,
      items: buildOrderItemsPayload(),
    });
  } catch {
    mobilePreview.value = null;
  }
}

watch(mobileOrderType, () => {
  mobileCart.value = [];
  mobilePointsToUse.value = 0;
  mobileBookingId.value = undefined;
  mobilePreview.value = null;
  showCheckoutSheet.value = false;
});

watch(
  () => mobileCart.value.length,
  (len) => {
    if (len === 0) showCheckoutSheet.value = false;
  }
);

watch(
  [() => scannedMember.value?.memberId, mobileCart, mobileBookingId, mobilePointsToUse],
  () => {
    refreshMobilePreview();
  },
  { deep: true }
);

async function loadAll() {
  const [mems, prods, vens, camps, ords, rule, cats] = await Promise.all([
    api.getMembers(),
    api.getProducts(),
    api.getVenues().catch(() => []),
    api.getCampaigns(),
    api.getOrders(),
    api.getPointsRule().catch(() => ({ points_to_rmb_rate: 0.1, max_deduct_percent: 0.3 })),
    api.getProductCategories().catch(() => []),
  ]);
  members.value = mems as any;
  products.value = prods as any;
  venues.value = vens as any;
  campaigns.value = camps as any;
  recentOrders.value = (ords as any[]).slice(0, 12);
  pointsRule.value = rule;
  productCategories.value = (cats as any[]) || [];

  if (rechargeCampaigns.value.length > 0 && !depositForm.value.campaignId) {
    selectDepositCampaign(rechargeCampaigns.value[0]);
  }
}

async function quickOpenScanner() {
  showLookupPanel.value = true;
  if (!cameraActive.value) {
    await toggleCamera();
  }
}

async function handleInspectToken() {
  if (!scanTokenInput.value.trim()) {
    ElMessage.warning('请扫描或输入贵宾出示的60秒动态会员码');
    return;
  }
  try {
    const res: any = await api.inspectMemberCode({
      dynamicToken: scanTokenInput.value.trim(),
    });
    scannedMember.value = res;
    scanTokenInput.value = res.token || scanTokenInput.value.trim();
    unifiedLookupInput.value = '';
    showLookupPanel.value = false;
    ElMessage.success(`已核验动态码：${res.name}（${res.memberNo}）`);
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleLookupByQuery(queryOverride?: string) {
  const q = (queryOverride ?? unifiedLookupInput.value).trim();
  if (!q) {
    ElMessage.warning('请输入动态码、手机号、姓名或 VIP 会籍号');
    return;
  }
  try {
    const res: any = await api.inspectMemberCode({
      memberQuery: q,
    });
    scannedMember.value = res;
    if (!queryOverride) {
      unifiedLookupInput.value = '';
      showLookupPanel.value = false;
    }
    ElMessage.success(`已定位贵宾：${res.name}（${res.memberNo}）`);
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleUnifiedLookup() {
  const val = unifiedLookupInput.value.trim();
  if (!val) {
    ElMessage.warning('请扫码或输入动态码 / 手机号 / 姓名');
    return;
  }
  if (val.startsWith('MC:')) {
    scanTokenInput.value = val;
    await handleInspectToken();
  } else {
    await handleLookupByQuery(val);
  }
}

function redirectToHttps() {
  if (typeof window === 'undefined') return;
  const host = window.location.hostname;
  window.location.href = `https://${host}:8443${window.location.pathname}${window.location.search}`;
}

function playScannerBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1880;
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.095);
    setTimeout(() => ctx.close().catch(() => {}), 200);
  } catch {
    // ignore audio restriction
  }
}

function getCanvasContext(w: number, h: number) {
  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement('canvas');
  }
  offscreenCanvas.width = w;
  offscreenCanvas.height = h;
  return offscreenCanvas.getContext('2d', { willReadFrequently: true });
}

function decodeQrFromCanvas(ctx: CanvasRenderingContext2D, w: number, h: number): string {
  const imageData = ctx.getImageData(0, 0, w, h);
  const code = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
  return code?.data?.trim() || '';
}

async function onQrDetected(decoded: string) {
  if (!decoded || scanHitSuccess.value) return;
  scanHitSuccess.value = true;
  playScannerBeep();
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(80);
    } catch {
      // ignore
    }
  }
  if (scanTargetMode.value === 'AUTH_CODE') {
    authCodeInput.value = decoded;
    await new Promise((r) => setTimeout(r, 180));
    stopCamera();
    scanTargetMode.value = 'MEMBER';
    if (scannedMember.value) showLookupPanel.value = false;
    await submitAuthCodePay();
    return;
  }
  scanTokenInput.value = decoded;
  await new Promise((r) => setTimeout(r, 180));
  stopCamera();
  await handleInspectToken();
}

function startBarcodeLoop() {
  if (!videoRef.value) return;
  if (scanRafId !== null) {
    cancelAnimationFrame(scanRafId);
    scanRafId = null;
  }

  const DetectorCtor = barcodeSupported ? (window as any).BarcodeDetector : null;
  let detector: any = null;
  if (DetectorCtor) {
    try {
      detector = new DetectorCtor({ formats: ['qr_code', 'code_128'] });
    } catch {
      try {
        detector = new DetectorCtor({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }
  }

  lastDecodeTs = 0;
  scanCycleCount = 0;
  isDecodingFrame = false;

  const tick = async (now: number) => {
    if (!cameraActive.value) return;
    scanRafId = requestAnimationFrame(tick);

    const video = videoRef.value;
    if (
      !video ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight ||
      isDecodingFrame ||
      now - lastDecodeTs < 100
    ) {
      return;
    }

    lastDecodeTs = now;
    isDecodingFrame = true;
    scanCycleCount += 1;

    try {
      let decoded = '';
      if (detector) {
        const codes = await detector.detect(video);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          decoded = String(codes[0].rawValue).trim();
        }
      }

      if (!decoded) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        // 优先裁剪中央扫码框区域，提升密集动态码识别速度与清晰度；每3帧补扫一次全画面
        if (scanCycleCount % 3 !== 0) {
          const roiSize = Math.round(Math.min(vw, vh) * 0.68);
          const sx = Math.max(0, Math.round((vw - roiSize) / 2));
          const sy = Math.max(0, Math.round((vh - roiSize) / 2));
          const targetSize = Math.min(520, roiSize);
          const ctx = getCanvasContext(targetSize, targetSize);
          if (ctx) {
            ctx.drawImage(video, sx, sy, roiSize, roiSize, 0, 0, targetSize, targetSize);
            decoded = decodeQrFromCanvas(ctx, targetSize, targetSize);
          }
        } else {
          const maxSide = 720;
          const scale = Math.min(1, maxSide / Math.max(vw, vh));
          const w = Math.max(1, Math.round(vw * scale));
          const h = Math.max(1, Math.round(vh * scale));
          const ctx = getCanvasContext(w, h);
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            decoded = decodeQrFromCanvas(ctx, w, h);
          }
        }
      }

      if (decoded) {
        await onQrDetected(decoded);
      }
    } catch {
      // ignore transient frame decode error
    } finally {
      isDecodingFrame = false;
    }
  };

  scanRafId = requestAnimationFrame(tick);
}

async function startCameraStream() {
  stopMediaTracksOnly();
  scanHitSuccess.value = false;
  torchOn.value = false;
  torchSupported.value = false;

  const constraints: MediaStreamConstraints = {
    video: {
      facingMode: { ideal: facingMode.value },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  };

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch {
    mediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }

  const track = mediaStream.getVideoTracks()[0];
  if (track && typeof track.getCapabilities === 'function') {
    const caps = track.getCapabilities() as any;
    if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
      track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {});
    }
    if (caps?.torch) {
      torchSupported.value = true;
    }
  }

  await nextTick();
  if (videoRef.value) {
    videoRef.value.srcObject = mediaStream;
    await videoRef.value.play().catch(() => {});
  }
  startBarcodeLoop();
}

async function toggleTorch() {
  const track = mediaStream?.getVideoTracks()[0];
  if (!track || !torchSupported.value) return;
  const next = !torchOn.value;
  try {
    await track.applyConstraints({ advanced: [{ torch: next } as any] });
    torchOn.value = next;
  } catch {
    ElMessage.warning('当前设备浏览器不支持网页控制闪光灯');
  }
}

async function switchCameraFacing() {
  facingMode.value = facingMode.value === 'environment' ? 'user' : 'environment';
  if (cameraActive.value) {
    try {
      await startCameraStream();
    } catch {
      ElMessage.warning('切换镜头失败，已保留当前镜头');
    }
  }
}

async function toggleCamera() {
  if (cameraActive.value) {
    stopCamera();
    return;
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    ElMessage.warning('实时视频流扫码需通过 HTTPS 访问（或使用外接蓝牙/USB扫码枪直接扫入）');
    return;
  }
  try {
    cameraActive.value = true;
    await startCameraStream();
  } catch (err: any) {
    stopCamera();
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      ElMessage.warning('未获得摄像头权限，请在浏览器地址栏允许访问摄像头后重试');
    } else if (name === 'NotReadableError' || name === 'TrackStartError') {
      ElMessage.warning('摄像头正被其他程序占用，请关闭占用后重试');
    } else {
      ElMessage.warning('未能打开实时摄像头，请确认设备摄像头可用或使用外接扫码枪');
    }
  }
}

function stopMediaTracksOnly() {
  if (scanRafId !== null) {
    cancelAnimationFrame(scanRafId);
    scanRafId = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => {
      if (torchOn.value) {
        t.applyConstraints({ advanced: [{ torch: false } as any] }).catch(() => {});
      }
      t.stop();
    });
    mediaStream = null;
  }
}

function stopCamera() {
  cameraActive.value = false;
  scanHitSuccess.value = false;
  torchOn.value = false;
  torchSupported.value = false;
  stopMediaTracksOnly();
}

// 支持蓝牙 / USB 硬件扫码枪无焦点全局瞬时扫入
function handleGlobalScannerKeydown(e: KeyboardEvent) {
  if (mobileSubPage.value !== 'CASHIER') return;
  const activeTag = (document.activeElement?.tagName || '').toLowerCase();
  if (activeTag === 'input' || activeTag === 'textarea') return;

  const now = Date.now();
  if (now - hwLastKeyTime > 120) {
    hwBuffer = '';
  }
  hwLastKeyTime = now;

  if (e.key === 'Enter') {
    const code = hwBuffer.trim();
    hwBuffer = '';
    if (activeScanPay.value && scanPayTab.value === 'AUTH_CODE' && /^\d{16,24}$/.test(code)) {
      e.preventDefault();
      playScannerBeep();
      authCodeInput.value = code;
      submitAuthCodePay();
      return;
    }
    if (code.startsWith('MC:') && code.length >= 12) {
      e.preventDefault();
      playScannerBeep();
      scanTokenInput.value = code;
      handleInspectToken();
    }
    return;
  }

  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    hwBuffer += e.key;
  }
}

function getCartQtyForProduct(productId: number): number {
  return mobileCart.value
    .filter((x) => x.productId === productId && !x.serviceCategory)
    .reduce((sum, x) => sum + Number(x.quantity || 0), 0);
}

function addMobileCart(p: any) {
  const key = `p-${p.id}`;
  const existing = mobileCart.value.find((x) => x.cartKey === key);
  if (existing) {
    existing.quantity += 1;
  } else {
    mobileCart.value.push({
      cartKey: key,
      productId: p.id,
      name: p.name,
      price: Number(p.price || 0),
      pointsPrice: Number(p.points_price || 0),
      supportCustody: p.support_custody === 1,
      quantity: 1,
      consumeMode: p.support_custody === 1 ? 'INTO_CUSTODY' : 'IN_STORE',
    });
  }
}

function toggleItemConsumeMode(idx: number) {
  const item = mobileCart.value[idx];
  if (!item || !item.supportCustody) return;
  item.consumeMode = item.consumeMode === 'INTO_CUSTODY' ? 'IN_STORE' : 'INTO_CUSTODY';
}

function openSpecialServiceModal(cat?: 'DINING' | 'TEAROOM' | 'MAHJONG') {
  if (cat) {
    selectSpecialCategory(cat);
  } else {
    selectSpecialCategory(specialForm.value.serviceCategory);
  }
  showSpecialModal.value = true;
}

function selectSpecialCategory(cat: 'DINING' | 'TEAROOM' | 'MAHJONG') {
  specialForm.value.serviceCategory = cat;
  const defaultMap: Record<'DINING' | 'TEAROOM' | 'MAHJONG', { name: string; price: number }> = {
    DINING: { name: '私房定制餐饮结算', price: 2800 },
    TEAROOM: { name: '私密茶室雅座 (2小时)', price: 580 },
    MAHJONG: { name: '独立棋牌包厢结算', price: 880 },
  };
  specialForm.value.customName = defaultMap[cat].name;
  specialForm.value.customPrice = defaultMap[cat].price;
  specialForm.value.quantity = 1;
}

function applySpecialPreset(preset: { name: string; price: number }) {
  specialForm.value.customName = preset.name;
  specialForm.value.customPrice = Number(preset.price || 0);
}

function confirmAddSpecialItem() {
  const cleanName = String(specialForm.value.customName || '').trim();
  const price = Number(specialForm.value.customPrice || 0);
  const qty = Math.max(1, Math.floor(Number(specialForm.value.quantity || 1)));
  if (!cleanName) {
    ElMessage.warning('请填写消费摘要名称');
    return;
  }
  if (!Number.isFinite(price) || price <= 0) {
    ElMessage.warning('请输入大于 0 的结算金额');
    return;
  }
  if (mobileOrderType.value === 'POINTS_EXCHANGE') {
    mobileOrderType.value = 'POS_CONSUME';
  }
  mobileCart.value.push({
    cartKey: `svc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    serviceCategory: specialForm.value.serviceCategory,
    customName: cleanName,
    customPrice: price,
    name: cleanName,
    price,
    pointsPrice: 0,
    supportCustody: false,
    quantity: qty,
    consumeMode: 'IN_STORE',
  });
  showSpecialModal.value = false;
  ElMessage.success(`已加入：${cleanName} ¥${(price * qty).toLocaleString()}`);
}

function addBookingRoomFee(bk: any) {
  mobileBookingId.value = bk.id;
  if (mobileOrderType.value === 'POINTS_EXCHANGE') {
    mobileOrderType.value = 'POS_CONSUME';
  }
  const cat: 'DINING' | 'MAHJONG' | 'TEAROOM' =
    bk.service_type === 'MAHJONG_ONLY' ? 'MAHJONG' : 'DINING';
  const fee = Number(bk.package_price || 0);
  if (fee > 0) {
    const key = `bk-${bk.id}`;
    if (!mobileCart.value.some((x) => x.cartKey === key)) {
      mobileCart.value.push({
        cartKey: key,
        serviceCategory: cat,
        customName: `${bk.venue_name} · 席位结算`,
        customPrice: fee,
        name: `${bk.venue_name} · 席位结算`,
        price: fee,
        pointsPrice: 0,
        supportCustody: false,
        quantity: 1,
        consumeMode: 'IN_STORE',
      });
    }
    ElMessage.success(`已关联预订并计入房费 ¥${fee.toLocaleString()}`);
  } else {
    selectSpecialCategory(cat);
    specialForm.value.customName = `${bk.venue_name} · 席位消费`;
    specialForm.value.customPrice = cat === 'MAHJONG' ? 880 : 2800;
    showSpecialModal.value = true;
    ElMessage.info('已自动关联预订定金，请核对本次餐饮/包房实际金额');
  }
}

function changeMobileQty(idx: number, delta: number) {
  const target = mobileCart.value[idx];
  if (!target) return;
  const next = target.quantity + delta;
  if (next <= 0) {
    mobileCart.value.splice(idx, 1);
  } else {
    target.quantity = next;
  }
}

async function handleBillSettledSuccess(orderNo: string, successText: string) {
  stopScanPayPolling();
  activeScanPay.value = null;
  authCodeInput.value = '';
  scanTargetMode.value = 'MEMBER';
  ElMessage.success(successText);
  showCheckoutSheet.value = false;
  mobileCart.value = [];
  keypadPwd.value = '';
  scanTokenInput.value = '';
  mobileBookingId.value = undefined;
  mobilePointsToUse.value = 0;
  mobilePreview.value = null;
  if (scannedMember.value?.memberNo) {
    await handleLookupByQuery(scannedMember.value.memberNo);
  }
  await loadAll();
}

function stopScanPayPolling() {
  if (scanPayPollTimer) {
    clearInterval(scanPayPollTimer);
    scanPayPollTimer = null;
  }
}

function startScanPayPolling(payOrderNo: string) {
  stopScanPayPolling();
  scanPayPollTimer = setInterval(async () => {
    try {
      const st: any = await api.getPayOrderStatus(payOrderNo);
      if (st.status === 'PAID') {
        stopScanPayPolling();
        await handleBillSettledSuccess(
          st.order?.order_no,
          `扫码收款成功！单号 ${st.order?.order_no}`
        );
      } else if (st.status === 'CANCELLED' || st.status === 'EXPIRED') {
        stopScanPayPolling();
        activeScanPay.value = null;
        ElMessage.warning('扫码支付单已取消或过期');
      }
    } catch {
      // ignore transient poll error
    }
  }, 2000);
}

async function confirmCurrentScanPay() {
  if (!activeScanPay.value?.payOrderNo || confirmingScanPay.value) return;
  confirmingScanPay.value = true;
  try {
    const res: any = await api.confirmPayOrder(activeScanPay.value.payOrderNo);
    await handleBillSettledSuccess(
      res.order?.order_no,
      `核销入账成功！单号 ${res.order?.order_no}`
    );
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    confirmingScanPay.value = false;
  }
}

async function submitAuthCodePay() {
  if (!activeScanPay.value || confirmingScanPay.value) return;
  const code = authCodeInput.value.trim();
  if (!code) {
    ElMessage.warning('请扫描或输入贵宾微信/支付宝付款码数字');
    return;
  }
  confirmingScanPay.value = true;
  try {
    const prevNo = activeScanPay.value.payOrderNo;
    const channel = activeScanPay.value.payChannel as 'WECHAT' | 'ALIPAY';
    const orderPayload = activeScanPay.value.orderPayload;
    const memberId = scannedMember.value?.memberId;
    if (!memberId) {
      ElMessage.warning('未识别贵宾会员');
      return;
    }
    const res: any = await api.createPayOrder({
      memberId,
      payChannel: channel,
      payMode: 'AUTH_CODE',
      authCode: code,
      orderPayload,
    });
    if (prevNo && prevNo !== res.payOrderNo) {
      api.cancelPayOrder(prevNo).catch(() => {});
    }
    if (res.status === 'PAID') {
      await handleBillSettledSuccess(res.order?.order_no, `被扫收款完成！单号 ${res.order?.order_no}`);
    } else {
      activeScanPay.value = { ...res, orderPayload };
      startScanPayPolling(res.payOrderNo);
      ElMessage.info('已发起扣款，正在等待付款确认...');
    }
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    confirmingScanPay.value = false;
  }
}

async function startAuthCodeCameraScan() {
  scanTargetMode.value = 'AUTH_CODE';
  showLookupPanel.value = true;
  if (!cameraActive.value) {
    await toggleCamera();
  }
}

async function cancelCurrentScanPay() {
  stopScanPayPolling();
  const payOrderNo = activeScanPay.value?.payOrderNo;
  activeScanPay.value = null;
  authCodeInput.value = '';
  scanTargetMode.value = 'MEMBER';
  if (payOrderNo) {
    api.cancelPayOrder(payOrderNo).catch(() => {});
  }
}

async function submitMobileBill() {
  if (!mobileCart.value.length) return;
  const isPointsExchange = mobileOrderType.value === 'POINTS_EXCHANGE';
  const needDynamic = isPointsExchange || mobilePayChannel.value === 'BALANCE' || mobilePayChannel.value === 'CREDIT_TAB';

  if (needDynamic && !scanTokenInput.value.trim()) {
    ElMessage.warning('储值/挂账/积分兑领须扫描贵宾60秒动态会员码 (MC:...)');
    return;
  }
  if (!needDynamic && !scannedMember.value?.memberId && !scanTokenInput.value.trim()) {
    ElMessage.warning('请先扫描或查找确定贵宾身份');
    return;
  }
  if (submittingBill.value) return;
  submittingBill.value = true;
  try {
    const orderPayload = {
      orderType: mobileOrderType.value,
      payChannel: isPointsExchange ? 'POINTS' : mobilePayChannel.value,
      pointsToUse: isPointsExchange ? 0 : mobilePointsToUse.value,
      bookingId: isPointsExchange ? undefined : mobileBookingId.value,
      items: buildOrderItemsPayload(),
    };

    if (!isPointsExchange && (mobilePayChannel.value === 'WECHAT' || mobilePayChannel.value === 'ALIPAY')) {
      let memberId = scannedMember.value?.memberId;
      if (!memberId && scanTokenInput.value.trim()) {
        const info: any = await api.inspectMemberCode({ dynamicToken: scanTokenInput.value.trim() });
        scannedMember.value = info;
        memberId = info.memberId;
      }
      const res: any = await api.createPayOrder({
        memberId,
        payChannel: mobilePayChannel.value,
        payMode: 'NATIVE_QR',
        orderPayload,
      });
      if (res.status === 'PAID') {
        await handleBillSettledSuccess(res.order.order_no, `收银完成！单号 ${res.order.order_no}`);
      } else {
        activeScanPay.value = { ...res, orderPayload };
        scanPayTab.value = 'NATIVE_QR';
        authCodeInput.value = '';
        startScanPayPolling(res.payOrderNo);
      }
    } else if (!needDynamic && scannedMember.value?.memberId) {
      const res: any = await api.createOrder({
        memberId: scannedMember.value.memberId,
        ...orderPayload,
      });
      await handleBillSettledSuccess(res.order.order_no, `收银完成！单号 ${res.order.order_no}`);
    } else {
      const res: any = await api.scanAndBill({
        dynamicToken: scanTokenInput.value.trim(),
        verifyMode: verifyMode.value,
        payPassword: keypadPwd.value,
        orderPayload,
      });

      if (res.status === 'PAID') {
        await handleBillSettledSuccess(res.order.order_no, `手机收银完成！单号 ${res.order.order_no}`);
      } else if (res.status === 'AWAITING_MEMBER_PASSWORD') {
        pendingVerifId.value = res.verificationId;
        startPolling(res.verificationId);
      }
    }
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    submittingBill.value = false;
  }
}

function startPolling(verifId: number) {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const st: any = await api.getVerificationStatus(verifId);
      if (st.status === 'CONFIRMED') {
        clearInterval(pollTimer);
        pendingVerifId.value = null;
        await handleBillSettledSuccess(
          st.order?.order_no,
          `贵宾手机端已输密确认！单号 ${st.order?.order_no} 收银完成`
        );
      } else if (st.status === 'CANCELLED' || st.status === 'EXPIRED') {
        clearInterval(pollTimer);
        pendingVerifId.value = null;
        ElMessage.warning('贵宾已取消或超时未确认');
      }
    } catch {
      clearInterval(pollTimer);
    }
  }, 2000);
}

function selectDepositCampaign(camp: any) {
  depositForm.value.campaignId = camp.id;
  depositForm.value.principalAmount = camp.threshold_amount;
}

async function submitMobileDeposit() {
  if (!scannedMember.value) {
    ElMessage.warning('请先扫描会员码或查询定位贵宾');
    return;
  }
  if (submittingDeposit.value) return;
  submittingDeposit.value = true;
  try {
    const res: any = await api.mobileDeposit({
      memberId: scannedMember.value.memberId,
      principalAmount: depositForm.value.principalAmount,
      campaignId: depositForm.value.campaignId,
      paymentChannel: depositForm.value.paymentChannel,
    });
    ElMessage.success(
      `入金成功！最新储值总额 ¥${Number(res.totalBalance).toLocaleString()}${
        res.rewardPoints ? `，获赠积分 ${res.rewardPoints}` : ''
      }${res.giftSummary ? `，${res.giftSummary}` : ''}`
    );
    if (scannedMember.value?.memberNo) {
      await handleLookupByQuery(scannedMember.value.memberNo);
    }
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    submittingDeposit.value = false;
  }
}

onMounted(() => {
  loadAll();
  window.addEventListener('keydown', handleGlobalScannerKeydown);
});
onUnmounted(() => {
  stopCamera();
  window.removeEventListener('keydown', handleGlobalScannerKeydown);
  if (pollTimer) clearInterval(pollTimer);
  stopScanPayPolling();
});
</script>

<style scoped>
.mpos-shell {
  min-height: 100vh;
  background: #0e0c09;
  color: #efe9de;
  display: flex;
  flex-direction: column;
}

.mpos-header {
  position: sticky;
  top: 0;
  z-index: 30;
  background: rgba(20, 17, 13, 0.96);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid rgba(197, 160, 89, 0.25);
  padding: 10px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.mpos-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.mpos-brand {
  min-width: 0;
}

.mpos-title {
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 600;
  color: #e4cc97;
  letter-spacing: 1.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mpos-sub {
  font-family: var(--font-num);
  font-size: 9.5px;
  color: #8f8474;
  letter-spacing: 1.5px;
}

.mpos-header-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.mpos-view-switch {
  display: inline-flex;
  background: #1a1611;
  border: 1px solid rgba(197, 160, 89, 0.28);
  border-radius: 5px;
  padding: 2px;
  gap: 2px;
}

.mpos-switch-btn {
  border: none;
  background: transparent;
  color: #a89f90;
  font-size: 11.5px;
  padding: 4px 10px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}

.mpos-switch-btn.active {
  background: #c5a059;
  color: #120f0c;
  font-weight: 600;
}

.mpos-nav-btn {
  border: 1px solid rgba(197, 160, 89, 0.32);
  background: rgba(197, 160, 89, 0.08);
  color: #e4cc97;
  font-size: 11.5px;
  padding: 5px 10px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}

.mpos-nav-btn.danger {
  border-color: rgba(217, 107, 92, 0.45);
  background: rgba(158, 42, 43, 0.16);
  color: #f0b8b3;
}

.mpos-staff-pill {
  font-size: 11.5px;
  color: #c8bca8;
  padding: 4px 8px;
  border-radius: 4px;
  background: #1b1712;
  border: 1px solid rgba(197, 160, 89, 0.18);
  white-space: nowrap;
}

.mpos-main {
  flex: 1;
  width: 100%;
  max-width: 1220px;
  margin: 0 auto;
  padding: 14px 16px 28px;
}

.mpos-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(320px, 0.8fr);
  gap: 16px;
  align-items: start;
}

.mpos-card {
  background: #16130e;
  border: 1px solid rgba(197, 160, 89, 0.25);
  border-radius: 8px;
  padding: 14px;
  margin-bottom: 14px;
}

.mpos-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.mpos-card-title {
  font-family: var(--font-serif);
  font-size: 13.5px;
  color: #e4cc97;
  font-weight: 600;
}

.mpos-camera-box {
  position: relative;
  height: 270px;
  background: #080705;
  border: 1px solid #c5a059;
  border-radius: 6px;
  overflow: hidden;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.mpos-camera-box.hit-success {
  border-color: #6cc48c;
  box-shadow: 0 0 18px rgba(108, 196, 140, 0.55);
}

.mpos-camera-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.mpos-camera-top-bar {
  position: absolute;
  top: 8px;
  left: 10px;
  right: 10px;
  z-index: 4;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mpos-camera-badge {
  font-size: 11px;
  color: #e4cc97;
  background: rgba(0, 0, 0, 0.72);
  border: 1px solid rgba(197, 160, 89, 0.4);
  padding: 3px 9px;
  border-radius: 4px;
}

.mpos-camera-tool-btn {
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(0, 0, 0, 0.65);
  color: #efe9de;
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 4px;
  cursor: pointer;
}

.mpos-camera-tool-btn.active {
  border-color: #e4cc97;
  color: #e4cc97;
  background: rgba(197, 160, 89, 0.25);
}

.mpos-scan-reticle {
  position: relative;
  width: 176px;
  height: 176px;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.38);
  pointer-events: none;
}

.mpos-scan-reticle .corner {
  position: absolute;
  width: 18px;
  height: 18px;
  border-color: #e4cc97;
  border-style: solid;
  border-width: 0;
}

.mpos-camera-box.hit-success .mpos-scan-reticle .corner {
  border-color: #6cc48c;
}

.mpos-scan-reticle .corner.tl {
  top: 0;
  left: 0;
  border-top-width: 3px;
  border-left-width: 3px;
}

.mpos-scan-reticle .corner.tr {
  top: 0;
  right: 0;
  border-top-width: 3px;
  border-right-width: 3px;
}

.mpos-scan-reticle .corner.bl {
  bottom: 0;
  left: 0;
  border-bottom-width: 3px;
  border-left-width: 3px;
}

.mpos-scan-reticle .corner.br {
  bottom: 0;
  right: 0;
  border-bottom-width: 3px;
  border-right-width: 3px;
}

.mpos-scan-line {
  position: absolute;
  left: 8px;
  right: 8px;
  height: 2px;
  background: linear-gradient(90deg, transparent, #e4cc97, transparent);
  box-shadow: 0 0 10px #c5a059;
  animation: mposLaser 1.8s ease-in-out infinite;
}

@keyframes mposLaser {
  0% {
    top: 10px;
  }
  50% {
    top: 162px;
  }
  100% {
    top: 10px;
  }
}

.mpos-camera-tip {
  position: absolute;
  bottom: 8px;
  z-index: 4;
  font-size: 11px;
  color: #e4cc97;
  background: rgba(0, 0, 0, 0.76);
  padding: 3px 10px;
  border-radius: 4px;
}

.mpos-https-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(230, 162, 60, 0.14);
  border: 1px solid rgba(230, 162, 60, 0.45);
  color: #f0d39c;
  font-size: 11.5px;
  line-height: 1.45;
}

.mpos-input-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}

.mpos-member-card {
  margin-top: 12px;
  padding: 12px;
  background: linear-gradient(135deg, #262017 0%, #19150f 100%);
  border: 1px solid #c5a059;
  border-radius: 6px;
}

.mpos-member-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mpos-member-name {
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 600;
  color: #fff;
}

.mpos-member-no {
  font-family: var(--font-num);
  font-size: 11px;
  color: #c5a059;
}

.mpos-member-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 10px;
  font-size: 11px;
}

.mpos-stat-label {
  color: #9c9181;
}

.mpos-stat-num {
  font-family: var(--font-num);
  font-size: 15px;
  font-weight: 700;
  color: #fff;
  margin-top: 2px;
}

.mpos-stat-num.gold {
  color: #e4cc97;
}

.mpos-mode-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: #16130e;
  border: 1px solid rgba(197, 160, 89, 0.28);
  border-radius: 6px;
  padding: 4px;
  gap: 4px;
  margin-bottom: 14px;
}

.mpos-mode-btn {
  border: none;
  background: transparent;
  color: #a89f90;
  padding: 9px 6px;
  font-size: 12.5px;
  font-weight: 600;
  border-radius: 4px;
  cursor: pointer;
}

.mpos-mode-btn.active {
  background: #c5a059;
  color: #120f0c;
}

.mpos-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.mpos-rate-hint {
  font-size: 11px;
  color: #9c9181;
}

.mpos-section-label,
.mpos-field-label {
  font-size: 11.5px;
  color: #9c9181;
  margin-bottom: 6px;
}

.mpos-product-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
  margin-bottom: 8px;
}

.mpos-product-item {
  position: relative;
  background: #1d1913;
  border: 1px solid rgba(197, 160, 89, 0.22);
  border-radius: 6px;
  padding: 8px 8px 7px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 62px;
  transition: border-color 0.15s, background 0.15s;
}

.mpos-product-item.selected {
  border-color: #c5a059;
  background: rgba(197, 160, 89, 0.14);
}

.mpos-item-badge {
  position: absolute;
  top: -5px;
  right: -4px;
  background: #c5a059;
  color: #14100b;
  font-family: var(--font-num);
  font-size: 10.5px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 9px;
  line-height: 16px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5);
}

.mpos-product-name {
  font-size: 12px;
  font-weight: 600;
  color: #efe9de;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.mpos-product-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 5px;
}

.mpos-product-price {
  font-family: var(--font-num);
  font-size: 12.5px;
  color: #e4cc97;
  font-weight: 700;
}

.mpos-cart-box {
  background: #1b1711;
  border-radius: 6px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border: 1px solid rgba(197, 160, 89, 0.22);
}

.mpos-cart-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 5px 0;
  border-bottom: 1px dashed rgba(197, 160, 89, 0.1);
}

.mpos-cart-name {
  color: #efe9de;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mpos-cart-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.mpos-qty-ctrl {
  display: inline-flex;
  align-items: center;
  border: 1px solid rgba(197, 160, 89, 0.3);
  border-radius: 4px;
  overflow: hidden;
}

.mpos-qty-btn {
  width: 22px;
  height: 22px;
  border: none;
  background: #251f17;
  color: #e4cc97;
  cursor: pointer;
}

.mpos-qty-val {
  padding: 0 7px;
  font-family: var(--font-num);
  font-size: 12.5px;
}

.mpos-cart-sub {
  font-family: var(--font-num);
  color: #e4cc97;
  min-width: 52px;
  text-align: right;
}

.mpos-remove-btn {
  border: none;
  background: transparent;
  color: #d96b5c;
  font-size: 11.5px;
  cursor: pointer;
  padding: 0;
}

.mpos-cart-extra {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed rgba(197, 160, 89, 0.18);
}

.mpos-cart-points {
  margin-top: 8px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mpos-preview-line {
  font-size: 11px;
  color: #b7a991;
  margin-top: 8px;
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px;
}

.mpos-total-row {
  border-top: 1px dashed rgba(197, 160, 89, 0.22);
  margin-top: 8px;
  padding-top: 8px;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.mpos-total-val {
  font-family: var(--font-num);
  font-size: 21px;
  font-weight: 700;
  color: #e4cc97;
}

.mpos-submit-btn {
  width: 100%;
  height: 42px;
  font-weight: 700;
  letter-spacing: 1px;
}

.mpos-pending-alert {
  margin-top: 10px;
  padding: 10px 12px;
  background: #261f12;
  border: 1px solid #c5a059;
  border-radius: 6px;
  font-size: 12px;
  color: #e4cc97;
}

.mpos-campaign-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
  margin-bottom: 12px;
}

.mpos-campaign-item {
  padding: 10px 12px;
  border-radius: 6px;
  cursor: pointer;
  border: 1px solid rgba(197, 160, 89, 0.22);
  background: #1b1711;
}

.mpos-campaign-item.active {
  border-color: #c5a059;
  background: rgba(197, 160, 89, 0.16);
}

.mpos-campaign-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mpos-campaign-title {
  font-family: var(--font-serif);
  font-weight: 600;
  font-size: 13px;
  color: #e4cc97;
}

.mpos-campaign-amt {
  font-family: var(--font-num);
  font-size: 16px;
  font-weight: 700;
  color: #fff;
}

.mpos-campaign-gift {
  font-size: 11px;
  color: #b7a990;
  margin-top: 4px;
}

.mpos-empty-orders {
  text-align: center;
  padding: 28px 0;
  color: #8f8474;
  font-size: 12px;
}

.mpos-order-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mpos-order-card {
  background: #1b1711;
  border: 1px solid rgba(197, 160, 89, 0.18);
  border-radius: 6px;
  padding: 10px 12px;
}

.mpos-order-head,
.mpos-order-mid {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mpos-order-no {
  font-family: var(--font-num);
  font-size: 11.5px;
  color: #9c9181;
}

.mpos-order-status {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 3px;
  background: rgba(197, 160, 89, 0.14);
  color: #e4cc97;
}

.mpos-order-status.paid {
  background: rgba(79, 120, 66, 0.25);
  color: #8fd4a4;
}

.mpos-order-mid {
  margin-top: 5px;
}

.mpos-order-member {
  font-size: 13px;
  font-weight: 600;
  color: #efe9de;
}

.mpos-order-amt {
  font-family: var(--font-num);
  font-size: 15px;
  font-weight: 700;
  color: #e4cc97;
}

.mpos-order-items {
  margin-top: 5px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11.5px;
  color: #c2b6a3;
}

.mpos-order-item-tag {
  background: rgba(255, 255, 255, 0.04);
  padding: 1px 6px;
  border-radius: 3px;
}

.mpos-order-time {
  margin-top: 5px;
  font-size: 10.5px;
  color: #7d7365;
}

.mpos-card-compact {
  padding: 10px 11px;
  margin-bottom: 10px;
}

.mpos-main.has-bottom-bar {
  padding-bottom: 84px;
}

.mpos-member-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.mpos-strip-left {
  min-width: 0;
  flex: 1;
}

.mpos-strip-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.mpos-qr-ok-badge {
  font-size: 10px;
  color: #8fd4a4;
  background: rgba(79, 120, 66, 0.22);
  border: 1px solid rgba(110, 180, 120, 0.4);
  padding: 0 5px;
  border-radius: 3px;
}

.mpos-strip-nums {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
  font-size: 11px;
  color: #a89f90;
}

.mpos-strip-nums strong {
  color: #e4cc97;
  font-family: var(--font-num);
}

.mpos-strip-actions {
  display: flex;
  gap: 5px;
  flex-shrink: 0;
}

.mpos-mini-btn {
  border: 1px solid rgba(197, 160, 89, 0.3);
  background: #1f1a13;
  color: #d8ccb8;
  font-size: 11px;
  padding: 5px 9px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}

.mpos-mini-btn.gold {
  border-color: #c5a059;
  color: #e4cc97;
  background: rgba(197, 160, 89, 0.14);
}

.mpos-booking-chips {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.mpos-booking-chip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 5px;
  background: rgba(197, 160, 89, 0.1);
  border: 1px dashed rgba(197, 160, 89, 0.4);
  cursor: pointer;
  font-size: 11px;
}

.mpos-bk-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.mpos-bk-tag {
  background: #8c6520;
  color: #fff;
  font-size: 9.5px;
  padding: 1px 5px;
  border-radius: 3px;
  flex-shrink: 0;
}

.mpos-bk-title {
  color: #efe9de;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mpos-bk-cta {
  color: #e4cc97;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}

.mpos-special-trigger {
  border: 1px solid #c5a059;
  background: rgba(197, 160, 89, 0.16);
  color: #e4cc97;
  font-size: 11.5px;
  font-weight: 600;
  padding: 5px 10px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
}

.mpos-cat-scroll {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 8px;
  margin-bottom: 8px;
  scrollbar-width: none;
}

.mpos-cat-scroll::-webkit-scrollbar {
  display: none;
}

.mpos-cat-pill {
  flex-shrink: 0;
  border: 1px solid rgba(197, 160, 89, 0.22);
  background: #14110c;
  color: #b4a792;
  font-size: 11.5px;
  padding: 5px 11px;
  border-radius: 14px;
  cursor: pointer;
}

.mpos-cat-pill.active {
  background: #c5a059;
  border-color: #c5a059;
  color: #120f0c;
  font-weight: 700;
}

.mpos-quick-service-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  border-radius: 6px;
  background: rgba(197, 160, 89, 0.1);
  border: 1px solid rgba(197, 160, 89, 0.32);
  color: #d8c8ad;
  font-size: 11.5px;
  cursor: pointer;
}

.mpos-quick-service-banner strong {
  color: #e4cc97;
  white-space: nowrap;
}

.mpos-sticky-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 40;
  background: rgba(20, 17, 13, 0.97);
  backdrop-filter: blur(10px);
  border-top: 1px solid #c5a059;
  padding: 9px 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.72);
}

.mpos-sticky-info {
  cursor: pointer;
  min-width: 0;
}

.mpos-sticky-count {
  font-size: 11px;
  color: #b7a991;
}

.mpos-sticky-count strong {
  color: #e4cc97;
}

.mpos-sticky-price {
  font-family: var(--font-num);
  font-size: 18px;
  font-weight: 700;
  color: #e4cc97;
  line-height: 1.15;
}

.mpos-sticky-btns {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-shrink: 0;
}

.mpos-clear-btn {
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: transparent;
  color: #b7a991;
  font-size: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
}

.mpos-go-pay-btn {
  border: none;
  background: linear-gradient(135deg, #c5a059, #9f7a37);
  color: #120f0c;
  font-size: 13px;
  font-weight: 700;
  padding: 9px 16px;
  border-radius: 6px;
  cursor: pointer;
}

.mpos-sheet-mask {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.mpos-sheet-panel {
  width: 100%;
  max-width: 540px;
  max-height: 88vh;
  overflow-y: auto;
  background: #17140f;
  border-top: 1px solid #c5a059;
  border-radius: 14px 14px 0 0;
  padding: 14px 14px 20px;
  box-shadow: 0 -14px 36px rgba(0, 0, 0, 0.85);
}

.mpos-sheet-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.mpos-special-cats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 12px;
}

.mpos-special-cat-btn {
  border: 1px solid rgba(197, 160, 89, 0.25);
  background: #120f0c;
  color: #c4b8a4;
  font-size: 12.5px;
  font-weight: 600;
  padding: 9px 6px;
  border-radius: 6px;
  cursor: pointer;
}

.mpos-special-cat-btn.active {
  background: #c5a059;
  border-color: #c5a059;
  color: #120f0c;
}

.mpos-preset-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.mpos-preset-tag {
  border: 1px solid rgba(197, 160, 89, 0.25);
  background: #1d1913;
  color: #e4cc97;
  font-size: 11px;
  padding: 5px 9px;
  border-radius: 4px;
  cursor: pointer;
}

.mpos-special-row {
  display: flex;
  gap: 10px;
  align-items: flex-end;
}

.mpos-native-input {
  width: 100%;
  height: 40px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(197, 160, 89, 0.32);
  background: #100e0b;
  color: #f3ede2;
  font-size: 16px;
  outline: none;
}

.mpos-native-input:focus {
  border-color: #e4cc97;
}

.mpos-cart-subnote {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.mpos-cat-micro {
  font-size: 10px;
  color: #b7a991;
  background: rgba(197, 160, 89, 0.14);
  padding: 0 5px;
  border-radius: 3px;
}

.mpos-custody-toggle {
  border: 1px solid rgba(197, 160, 89, 0.32);
  background: transparent;
  color: #e4cc97;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 3px;
  cursor: pointer;
}

.mpos-pay-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.mpos-pay-btn {
  border: 1px solid rgba(197, 160, 89, 0.22);
  background: #120f0c;
  color: #c2b6a3;
  font-size: 12px;
  padding: 8px 4px;
  border-radius: 6px;
  cursor: pointer;
}

.mpos-pay-btn.active {
  background: rgba(197, 160, 89, 0.2);
  border-color: #c5a059;
  color: #e4cc97;
  font-weight: 700;
}

.mpos-need-qr-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(230, 162, 60, 0.12);
  border: 1px solid rgba(230, 162, 60, 0.4);
  color: #f0d39c;
  font-size: 11.5px;
}

@media (min-width: 1024px) {
  .mpos-view-switch {
    display: none;
  }

  .mpos-sheet-mask {
    align-items: center;
  }

  .mpos-sheet-panel {
    border-radius: 12px;
    border: 1px solid #c5a059;
  }
}

@media (max-width: 1023px) {
  .mpos-grid {
    grid-template-columns: 1fr;
  }

  .mpos-hide-mobile {
    display: none;
  }
}

@media (max-width: 639px) {
  .mpos-header {
    padding: 7px 10px;
  }

  .mpos-main {
    padding: 8px 8px 24px;
  }

  .mpos-staff-pill {
    display: none;
  }

  .mpos-card {
    padding: 10px;
  }

  .mpos-shell :deep(.el-input__inner) {
    font-size: 16px;
  }
}

@media (max-width: 360px) {
  .mpos-product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.mpos-scanpay-panel {
  max-width: 440px;
}

.mpos-scanpay-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 99px;
  font-weight: 600;
}

.mpos-scanpay-badge.live {
  background: rgba(103, 194, 58, 0.18);
  color: #8ce063;
  border: 1px solid rgba(103, 194, 58, 0.45);
}

.mpos-scanpay-badge.sim {
  background: rgba(197, 160, 89, 0.16);
  color: #e4cc97;
  border: 1px solid rgba(197, 160, 89, 0.4);
}

.mpos-scanpay-amount-box {
  text-align: center;
  padding: 12px 10px;
  margin-bottom: 12px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(197, 160, 89, 0.2);
}

.mpos-scanpay-meta {
  font-size: 12px;
  color: #c2b6a3;
}

.mpos-scanpay-money {
  font-size: 28px;
  font-weight: 700;
  color: #e4cc97;
  margin: 4px 0;
  font-family: 'Georgia', serif;
}

.mpos-scanpay-orderno {
  font-size: 11px;
  color: #8b7e6b;
  letter-spacing: 0.4px;
}

.mpos-scanpay-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 12px;
}

.mpos-scanpay-tab {
  background: #120f0c;
  border: 1px solid rgba(197, 160, 89, 0.25);
  color: #c2b6a3;
  border-radius: 6px;
  padding: 8px 6px;
  font-size: 12.5px;
  cursor: pointer;
}

.mpos-scanpay-tab.active {
  background: rgba(197, 160, 89, 0.2);
  border-color: #c5a059;
  color: #e4cc97;
  font-weight: 700;
}

.mpos-scanpay-qr-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.mpos-scanpay-qr-frame {
  background: #ffffff;
  padding: 12px;
  border-radius: 10px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
}

.mpos-scanpay-qr-img {
  width: 210px;
  height: 210px;
  display: block;
  object-fit: contain;
}

.mpos-scanpay-hint {
  font-size: 12px;
  line-height: 1.5;
  color: #c2b6a3;
  text-align: center;
  padding: 0 6px;
}

.mpos-scanpay-auth-area {
  padding: 6px 0 4px;
}

.mpos-scanpay-cancel-btn {
  width: 100%;
  margin-top: 10px;
  background: transparent;
  border: 1px solid rgba(197, 160, 89, 0.25);
  color: #9f927d;
  border-radius: 6px;
  padding: 9px;
  font-size: 12.5px;
  cursor: pointer;
}
</style>
