<template>
  <div>
    <!-- 东方隐奢私宅 · 岁时雅集横幅（不展示个人余额与隐私资产） -->
    <div class="heirloom-card" :data-watermark="clubSettings?.club_name || '瀾庭'" style="padding: 20px 18px">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px">
        <div style="display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1">
          <span class="seal-badge">{{ clubSettings?.hero_badge || '岁时雅集' }}</span>
          <span
            style="
              font-family: var(--font-num);
              font-size: 10px;
              letter-spacing: 1.2px;
              color: var(--brass);
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            "
          >
            {{ clubSettings?.club_subtitle || 'LANTING MANOR' }}
          </span>
        </div>

        <button class="btn-ghost" style="padding: 6px 10px; font-size: 11px" @click="$emit('open-qr')">
          出示会员码
        </button>
      </div>

      <div
        style="
          font-family: var(--font-serif);
          font-size: clamp(18px, 5vw, 22px);
          font-weight: 600;
          color: var(--ink-light);
          margin-top: 12px;
          letter-spacing: 2px;
          line-height: 1.35;
        "
      >
        {{ clubSettings?.hero_title || '大隐于市 · 盛筵待知音' }}
      </div>

      <div
        style="
          font-size: 12px;
          color: var(--ink-secondary);
          line-height: 1.75;
          margin-top: 12px;
          padding-top: 12px;
          border-top: 1px solid rgba(197, 160, 89, 0.16);
        "
      >
        {{
          clubSettings?.hero_desc ||
          '一席私宴须隔日而备，两局手谈伴古树茶香。名庄佳酿与古巴雪茄皆由专属执事为您恒温侍奉。'
        }}
      </div>

      <div
        style="
          margin-top: 14px;
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        "
      >
        <span style="font-size: 11px; color: var(--brass)">
          今日执事值守 · 营业时段 {{ clubSettings?.open_hours || '11:00 - 23:30' }}
        </span>
        <div style="display: flex; gap: 8px">
          <button
            v-if="isLoggedIn"
            class="btn-ghost"
            style="padding: 5px 11px; font-size: 11px"
            @click="$emit('navigate', 'profile')"
          >
            个人中心
          </button>
          <button
            v-else
            class="btn-ghost"
            style="padding: 5px 11px; font-size: 11px"
            @click="$emit('open-auth', 'LOGIN')"
          >
            会籍登录
          </button>
          <button
            class="btn-brass"
            style="padding: 5px 12px; font-size: 11px"
            @click="$emit('navigate', 'booking')"
          >
            预约席位
          </button>
        </div>
      </div>
    </div>

    <!-- 图1：餐饮包房与棋牌房间动态展示 -->
    <div class="lacquer-card" style="margin-top: 16px">
      <div class="section-header">
        <span class="section-title-cn">餐饮包房 · 棋牌雅室</span>
        <span class="section-sub-en">
          私宴 {{ diningVenues.length }} 席 · 棋牌 {{ mahjongVenues.length }} 间
        </span>
      </div>

      <div class="pillar-grid" style="margin-top: 10px">
        <div
          v-for="(v, idx) in displayVenues"
          :key="v.id || idx"
          @click="$emit('navigate', 'booking')"
          style="
            padding: 14px;
            border-radius: 8px;
            background: #12100d;
            border: 1px solid rgba(197, 160, 89, 0.16);
            cursor: pointer;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            transition: border-color 0.2s ease;
          "
        >
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap">
              <span style="font-family: var(--font-serif); font-size: 11px; color: var(--brass); letter-spacing: 1.5px">
                {{ chineseNumeral(idx) }} · {{ venueCategoryLabel(v) }}
              </span>
              <span
                :class="v.has_dining_table === 1 ? 'seal-badge' : 'brass-badge'"
                style="font-size: 9px; padding: 1px 6px"
              >
                {{ v.has_dining_table === 1 ? (v.min_advance_days_for_dining > 0 ? `提前${v.min_advance_days_for_dining}天订` : '私宴席位') : '随时可订' }}
              </span>
            </div>

            <div style="font-family: var(--font-serif); font-size: 15px; font-weight: 600; margin-top: 8px; letter-spacing: 0.5px; line-height: 1.4; color: var(--ink-light)">
              {{ v.name }}
            </div>

            <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 5px; line-height: 1.55">
              {{ v.description || '尊享私密独立空间，专属管家侍茶配餐' }}
            </div>
          </div>

          <div
            style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-top: 10px;
              padding-top: 8px;
              border-top: 1px dashed rgba(197, 160, 89, 0.14);
              font-size: 11px;
            "
          >
            <span style="color: var(--ink-muted)">
              可容 <strong style="color: var(--brass-light)">{{ v.max_guests || 10 }}</strong> 位
              <template v-if="v.has_dining_table === 1 && v.has_mahjong_table === 1"> · 含麻将桌</template>
            </span>
            <span style="color: var(--brass); font-family: var(--font-num)">
              {{ Number(v.package_price || 0) > 0 ? `¥${Number(v.package_price).toLocaleString()} 起 →` : '前往约席 →' }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 图2：馆藏雅赏 · 雪茄 / 酒 / 茶（支持 Tab 切换与详情在线选购） -->
    <div class="lacquer-card" v-if="collectionTotalCount > 0">
      <div class="section-header">
        <span class="section-title-cn">馆藏雅赏 · 名品风物</span>
        <span class="section-sub-en">CURATED COLLECTION</span>
      </div>

      <div
        class="segmented-bar"
        :style="{
          gridTemplateColumns: `repeat(${Math.max(1, visibleCollectionTabs.length)}, minmax(68px, 1fr))`,
          marginBottom: '12px',
          overflowX: 'auto',
        }"
      >
        <div
          v-for="tab in visibleCollectionTabs"
          :key="tab.key"
          class="segment-item"
          :class="{ active: activeCollectionTab === tab.key }"
          @click="activeCollectionTab = tab.key"
        >
          {{ tab.label }}
          <span style="font-size: 10px; opacity: 0.78">({{ countByCategory(tab.key) }})</span>
        </div>
      </div>

      <div v-if="activeTabProducts.length" class="showcase-grid">
        <div
          v-for="item in activeTabProducts"
          :key="item.id"
          @click="openProductDetail(item)"
          style="
            padding: 12px;
            border-radius: 8px;
            background: #12100d;
            border: 1px solid rgba(197, 160, 89, 0.14);
            cursor: pointer;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
          "
        >
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px">
              <span class="brass-badge" style="font-size: 9px">{{ categoryLabel(item.category) }}</span>
              <span
                style="font-size: 10px; white-space: nowrap; flex-shrink: 0"
                :style="{ color: Number(item.stock_qty || 0) > 0 ? 'var(--ink-muted)' : '#d96b5c' }"
              >
                {{ Number(item.stock_qty || 0) > 0 ? `库藏 ${item.stock_qty}${item.unit || '件'}` : '已售罄' }}
              </span>
            </div>
            <div
              style="
                font-family: var(--font-serif);
                font-size: 13px;
                font-weight: 600;
                color: var(--ink-light);
                margin-top: 8px;
                line-height: 1.4;
              "
            >
              {{ item.name }}
            </div>
            <div
              v-if="item.vintage_or_origin"
              style="font-size: 10px; color: var(--brass); margin-top: 4px"
            >
              {{ item.vintage_or_origin }}
            </div>
          </div>
          <div>
            <div
              v-if="item.description"
              style="
                font-size: 11px;
                color: var(--ink-secondary);
                margin-top: 6px;
                line-height: 1.45;
                display: -webkit-box;
                -webkit-line-clamp: 2;
                -webkit-box-orient: vertical;
                overflow: hidden;
              "
            >
              {{ item.description }}
            </div>
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-top: 8px;
                padding-top: 6px;
                border-top: 1px dashed rgba(197, 160, 89, 0.12);
                font-size: 11px;
              "
            >
              <span style="font-family: var(--font-num); color: var(--brass-light); font-weight: 600">
                <template v-if="Number(item.price || 0) > 0">
                  ¥{{ Number(item.price).toLocaleString() }}<small style="font-weight: 400; color: var(--ink-muted)">/{{ item.unit || '份' }}</small>
                </template>
                <template v-else-if="Number(item.points_price || 0) > 0">
                  {{ Number(item.points_price).toLocaleString() }} 积分
                </template>
              </span>
              <span style="color: var(--brass); font-size: 11px; font-weight: 600">
                {{ Number(item.stock_qty || 0) > 0 ? '详情 · 购买 →' : '查看详情 →' }}
              </span>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="empty-state" style="padding: 20px 0">
        该品类暂无公开展示藏品，敬请移步其他风物分类
      </div>
    </div>

    <div
      v-if="isLoggedIn && (overview?.cigars?.length || overview?.bookings?.length)"
      class="home-member-split"
    >
      <!-- 西班牙雪松恒温雪茄房实时遥测（仅登录后展示个人私柜） -->
      <div class="lacquer-card" v-if="overview?.cigars?.length">
        <div class="section-header">
          <span class="section-title-cn">雪茄私柜 · 实时醇化遥测</span>
          <span class="section-sub-en">HUMIDOR TELEMETRY</span>
        </div>
        <div
          v-for="cg in overview.cigars.slice(0, 2)"
          :key="cg.id"
          style="
            padding: 12px 14px;
            background: #12100d;
            border-left: 2px solid var(--brass);
            border-radius: 4px;
            margin-bottom: 10px;
          "
        >
          <div style="display: flex; justify-content: space-between; align-items: baseline">
            <span style="font-family: var(--font-serif); font-size: 14px; font-weight: 600; color: var(--ink-light)">
              {{ cg.cigar_name }}
            </span>
            <span style="font-family: var(--font-num); font-size: 12px; color: var(--brass-light)">
              醇化 {{ cg.agedDays }} 日
            </span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--ink-secondary); margin-top: 6px">
            <span>仓位 {{ cg.slot_no }} · 存余 {{ cg.remaining_count }}/{{ cg.initial_count }} 支</span>
            <span style="color: #7ab88f">{{ cg.current_temp }}°C · {{ cg.current_humidity }}%RH</span>
          </div>
        </div>
      </div>

      <!-- 近期预约席位凭证（宣纸质感，仅登录后展示） -->
      <div class="parchment-card" v-if="overview?.bookings?.length">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #d8cebc; padding-bottom: 10px; margin-bottom: 12px">
          <div>
            <div style="font-family: var(--font-serif); font-size: 15px; font-weight: 700; color: #1a1713; letter-spacing: 1.5px">
              近期候席预约函
            </div>
            <div style="font-size: 11px; color: #7a6f5d; margin-top: 2px">管家已按您的忌口偏好备妥席位</div>
          </div>
          <span class="seal-badge">已锁席</span>
        </div>

        <div
          v-for="bk in overview.bookings.slice(0, 2)"
          :key="bk.id"
          style="padding: 8px 0; border-bottom: 1px dashed #dcd2c0"
        >
          <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; color: #1a1713">
            <span style="font-family: var(--font-serif)">{{ bk.venue_name }}</span>
            <span style="font-family: var(--font-num)">
              {{ bk.booking_date }} · {{ bk.time_slot === 'LUNCH' ? '午席' : '晚席' }}
            </span>
          </div>
          <div v-if="bk.dietaryTags?.length" style="margin-top: 5px; font-size: 11px; color: var(--vermilion)">
            主厨忌口叮嘱：{{ bk.dietaryTags.join(' · ') }}
          </div>
        </div>
      </div>
    </div>

    <!-- 底部会所礼宾信息 -->
    <div
      style="
        text-align: center;
        margin-top: 22px;
        font-size: 11px;
        color: var(--ink-muted);
        line-height: 1.8;
      "
    >
      <div>营业时间：{{ clubSettings?.open_hours || '11:00 - 23:30' }}</div>
      <div v-if="clubSettings?.club_address">{{ clubSettings.club_address }}</div>
      <div v-if="clubSettings?.contact_phone">礼宾专线：{{ clubSettings.contact_phone }}</div>
    </div>

    <!-- 悬浮购藏袋快捷条（多件选购） -->
    <div
      v-if="cart.length > 0"
      style="
        position: fixed;
        bottom: 76px;
        left: 50%;
        transform: translateX(-50%);
        width: calc(100% - 32px);
        max-width: 520px;
        background: linear-gradient(135deg, #251e14, #17130d);
        border: 1px solid var(--brass);
        border-radius: 10px;
        padding: 10px 14px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        z-index: 45;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.72);
      "
    >
      <div style="min-width: 0">
        <div style="font-size: 12px; color: var(--brass-light); font-weight: 600">
          购藏清单 · 已选 {{ cartTotalCount }} 件
        </div>
        <div style="font-family: var(--font-num); font-size: 13px; color: var(--ink-light); margin-top: 1px">
          合计 ¥{{ cartTotalAmount.toLocaleString() }}
        </div>
      </div>
      <div style="display: flex; gap: 8px; flex-shrink: 0">
        <button class="btn-ghost" style="padding: 6px 10px; font-size: 11px" @click="clearCart">清空</button>
        <button class="btn-brass" style="padding: 7px 14px; font-size: 12px" @click="openCartModal">
          去结算 →
        </button>
      </div>
    </div>

    <!-- 弹窗1：名品风物详情与在线购藏下单 -->
    <div v-if="selectedProduct" class="modal-mask" @click.self="closeProductModal">
      <div class="modal-panel" style="position: relative">
        <button
          class="btn-ghost"
          style="position: absolute; top: 14px; right: 14px; padding: 3px 9px; font-size: 12px"
          @click="closeProductModal"
        >
          ✕
        </button>

        <!-- 下单成功回执 -->
        <div v-if="orderReceipt">
          <div style="text-align: center; padding: 8px 0 12px">
            <span class="seal-badge">{{ orderReceipt.isPendingOnline ? '待核实收款' : '购藏已落定' }}</span>
            <div style="font-family: var(--font-serif); font-size: 19px; font-weight: 600; color: var(--ink-light); margin-top: 10px">
              {{ orderReceipt.title }}
            </div>
            <div style="font-family: var(--font-num); font-size: 12px; color: var(--brass); margin-top: 4px">
              单号 {{ orderReceipt.orderNo }}
            </div>
          </div>

          <div style="background: #12100d; border: 1px solid rgba(197, 160, 89, 0.22); border-radius: 8px; padding: 12px; font-size: 12px; line-height: 1.7; color: var(--ink-secondary)">
            <div>品项摘要：<strong style="color: var(--ink-light)">{{ orderReceipt.summary }}</strong></div>
            <div>支付方式：<strong style="color: var(--brass-light)">{{ orderReceipt.channelLabel }}</strong></div>
            <div v-if="orderReceipt.pointsUsed > 0">
              积分抵用：<strong style="color: var(--brass)">{{ orderReceipt.pointsUsed.toLocaleString() }} 分</strong>
              <span v-if="orderReceipt.pointsDeductAmount > 0">（抵 ¥{{ orderReceipt.pointsDeductAmount.toLocaleString() }}）</span>
            </div>
            <div>
              实付金额：<strong style="font-family: var(--font-num); color: var(--brass-light)">¥{{ Number(orderReceipt.payableAmount || 0).toLocaleString() }}</strong>
            </div>
            <div style="margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(197, 160, 89, 0.16); color: #9fcba9">
              {{ orderReceipt.detailTip }}
            </div>
          </div>

          <div style="display: flex; gap: 10px; margin-top: 14px">
            <button
              class="btn-ghost"
              style="flex: 1; padding: 10px; font-size: 12px"
              @click="goToVaultFromReceipt"
            >
              前往「私藏」查看
            </button>
            <button
              class="btn-brass"
              style="flex: 1; padding: 10px; font-size: 12px"
              @click="closeProductModal"
            >
              继续雅集选购
            </button>
          </div>
        </div>

        <!-- 商品详情 + 在线购买表单 -->
        <div v-else>
          <div style="display: flex; align-items: center; gap: 8px; padding-right: 36px">
            <span class="brass-badge">{{ categoryLabel(selectedProduct.category) }}</span>
            <span v-if="selectedProduct.support_custody === 1" class="seal-badge" style="font-size: 10px">支持入窖私藏</span>
          </div>

          <div style="font-family: var(--font-serif); font-size: 19px; font-weight: 600; color: var(--ink-light); margin-top: 10px; line-height: 1.35">
            {{ selectedProduct.name }}
          </div>
          <div v-if="selectedProduct.vintage_or_origin" style="font-size: 12px; color: var(--brass); margin-top: 4px">
            {{ selectedProduct.vintage_or_origin }}
          </div>
          <div style="font-size: 12px; color: var(--ink-secondary); margin-top: 8px; line-height: 1.65">
            {{ selectedProduct.description || '会所甄选典藏臻品，品质溯源直供。' }}
          </div>

          <div
            style="
              margin-top: 12px;
              padding: 10px 12px;
              border-radius: 8px;
              background: #12100d;
              border: 1px solid rgba(197, 160, 89, 0.18);
              display: flex;
              justify-content: space-between;
              align-items: center;
              flex-wrap: wrap;
              gap: 8px;
            "
          >
            <div>
              <span style="font-family: var(--font-num); font-size: 20px; font-weight: 700; color: var(--brass-light)">
                ¥{{ Number(selectedProduct.price || 0).toLocaleString() }}
              </span>
              <span style="font-size: 11px; color: var(--ink-muted)"> / {{ selectedProduct.unit || '份' }}</span>
              <span
                v-if="Number(selectedProduct.points_price || 0) > 0"
                style="font-size: 11px; color: var(--brass); margin-left: 8px"
              >
                · 可用 {{ Number(selectedProduct.points_price).toLocaleString() }} 积分兑领
              </span>
            </div>
            <span
              style="font-size: 11px"
              :style="{ color: Number(selectedProduct.stock_qty || 0) > 0 ? '#7ab88f' : '#d96b5c' }"
            >
              {{ Number(selectedProduct.stock_qty || 0) > 0 ? `在库 ${selectedProduct.stock_qty} ${selectedProduct.unit || '件'}` : '暂已售罄' }}
            </span>
          </div>

          <template v-if="Number(selectedProduct.stock_qty || 0) > 0">
            <!-- 数量与交付方式 -->
            <div style="margin-top: 14px; display: flex; justify-content: space-between; align-items: center">
              <span class="field-label" style="margin-bottom: 0">选购数量</span>
              <div style="display: flex; align-items: center; gap: 10px">
                <button class="btn-ghost" style="padding: 4px 12px; font-size: 15px" @click="changeBuyQty(-1)">-</button>
                <span style="font-family: var(--font-num); font-size: 16px; min-width: 28px; text-align: center; color: var(--ink-light)">
                  {{ buyForm.quantity }}
                </span>
                <button class="btn-ghost" style="padding: 4px 12px; font-size: 15px" @click="changeBuyQty(1)">+</button>
              </div>
            </div>

            <div style="margin-top: 12px">
              <span class="field-label">交付与享用方式</span>
              <div style="display: flex; gap: 8px; flex-wrap: wrap">
                <span
                  v-if="selectedProduct.support_custody === 1"
                  class="tag-pill"
                  :class="{ 'active-brass': buyForm.consumeMode === 'INTO_CUSTODY' }"
                  @click="buyForm.consumeMode = 'INTO_CUSTODY'"
                >
                  存入私藏窖仓/雪茄柜
                </span>
                <span
                  class="tag-pill"
                  :class="{ 'active-brass': buyForm.consumeMode === 'TAKEAWAY' }"
                  @click="buyForm.consumeMode = 'TAKEAWAY'"
                >
                  礼盒到店自提
                </span>
                <span
                  class="tag-pill"
                  :class="{ 'active-brass': buyForm.consumeMode === 'IN_STORE' }"
                  @click="buyForm.consumeMode = 'IN_STORE'"
                >
                  到店品鉴享用
                </span>
              </div>
              <div style="font-size: 11px; color: var(--ink-muted); margin-top: 4px">
                <template v-if="buyForm.consumeMode === 'INTO_CUSTODY'">
                  购入成单后自动建档转入您的「私藏」，恒温专人侍奉。
                </template>
                <template v-else-if="buyForm.consumeMode === 'TAKEAWAY'">
                  会所执事备妥礼盒后，凭会员档案到店提取携归。
                </template>
                <template v-else>
                  可结合席位预约，由侍酒/执事在到店期间为您安排席间品鉴。
                </template>
              </div>
            </div>

            <!-- 未登录时提示登录或先加入购藏袋 -->
            <div v-if="!isLoggedIn" style="margin-top: 16px; display: flex; gap: 10px">
              <button class="btn-ghost" style="flex: 1; padding: 11px; font-size: 12px" @click="addCurrentToCart">
                加入购藏袋
              </button>
              <button class="btn-brass" style="flex: 1.4; padding: 11px; font-size: 12px" @click="$emit('open-auth', 'LOGIN')">
                登录会籍立即购买
              </button>
            </div>

            <!-- 已登录：完整支付方式与安全核验下单 -->
            <div v-else style="margin-top: 14px; padding-top: 12px; border-top: 1px dashed rgba(197, 160, 89, 0.2)">
              <span class="field-label">选择支付通道</span>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px">
                <div
                  @click="selectBuyChannel('BALANCE')"
                  style="padding: 9px 10px; border-radius: 6px; cursor: pointer; border: 1px solid; font-size: 12px"
                  :style="{
                    borderColor: buyForm.payChannel === 'BALANCE' ? 'var(--brass)' : 'rgba(197,160,89,0.18)',
                    background: buyForm.payChannel === 'BALANCE' ? 'rgba(197,160,89,0.14)' : '#12100d',
                    color: buyForm.payChannel === 'BALANCE' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                  }"
                >
                  <div>会籍储值余额</div>
                  <div style="font-size: 10px; color: var(--ink-muted); margin-top: 2px">
                    可用 ¥{{ Number(member?.totalBalance || 0).toLocaleString() }}
                  </div>
                </div>

                <div
                  v-if="Number(selectedProduct.points_price || 0) > 0"
                  @click="selectBuyChannel('POINTS')"
                  style="padding: 9px 10px; border-radius: 6px; cursor: pointer; border: 1px solid; font-size: 12px"
                  :style="{
                    borderColor: buyForm.payChannel === 'POINTS' ? 'var(--brass)' : 'rgba(197,160,89,0.18)',
                    background: buyForm.payChannel === 'POINTS' ? 'rgba(197,160,89,0.14)' : '#12100d',
                    color: buyForm.payChannel === 'POINTS' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                  }"
                >
                  <div>积分全额兑领</div>
                  <div style="font-size: 10px; color: var(--ink-muted); margin-top: 2px">
                    需 {{ (Number(selectedProduct.points_price) * buyForm.quantity).toLocaleString() }} 分
                  </div>
                </div>

                <div
                  @click="selectBuyChannel('WECHAT')"
                  style="padding: 9px 10px; border-radius: 6px; cursor: pointer; border: 1px solid; font-size: 12px"
                  :style="{
                    borderColor: buyForm.payChannel === 'WECHAT' ? 'var(--brass)' : 'rgba(197,160,89,0.18)',
                    background: buyForm.payChannel === 'WECHAT' ? 'rgba(197,160,89,0.14)' : '#12100d',
                    color: buyForm.payChannel === 'WECHAT' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                  }"
                >
                  <div>微信支付</div>
                  <div style="font-size: 10px; color: var(--ink-muted); margin-top: 2px">
                    {{ gatewayStatus?.wechatPay?.ready ? `商户通道 (${gatewayStatus.wechatPay.mode})` : '线上订单核收' }}
                  </div>
                </div>

                <div
                  @click="selectBuyChannel('ALIPAY')"
                  style="padding: 9px 10px; border-radius: 6px; cursor: pointer; border: 1px solid; font-size: 12px"
                  :style="{
                    borderColor: buyForm.payChannel === 'ALIPAY' ? 'var(--brass)' : 'rgba(197,160,89,0.18)',
                    background: buyForm.payChannel === 'ALIPAY' ? 'rgba(197,160,89,0.14)' : '#12100d',
                    color: buyForm.payChannel === 'ALIPAY' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                  }"
                >
                  <div>支付宝支付</div>
                  <div style="font-size: 10px; color: var(--ink-muted); margin-top: 2px">
                    {{ gatewayStatus?.alipay?.ready ? `商户通道 (${gatewayStatus.alipay.mode})` : '线上订单核收' }}
                  </div>
                </div>
              </div>

              <!-- 积分抵现选择（仅现金/储值购买且规则生效时显示） -->
              <div
                v-if="buyForm.payChannel !== 'POINTS' && canUsePointsDeduct"
                style="margin-bottom: 10px; padding: 9px 10px; border-radius: 6px; background: rgba(197, 160, 89, 0.08); border: 1px solid rgba(197, 160, 89, 0.18)"
              >
                <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #d8c7a3">
                  <span>积分抵现（当前 {{ Number(member?.pointsBalance || 0).toLocaleString() }} 分）</span>
                  <button
                    type="button"
                    class="btn-ghost"
                    style="padding: 2px 8px; font-size: 10px"
                    @click="applyMaxPointsSingle"
                  >
                    最大可抵
                  </button>
                </div>
                <input
                  v-model.number="buyForm.pointsToUse"
                  type="number"
                  min="0"
                  :max="Number(member?.pointsBalance || 0)"
                  class="field-input"
                  style="margin-top: 6px; font-size: 16px"
                  placeholder="输入欲抵扣积分数（0 表示不抵扣）"
                />
              </div>

              <div style="margin-bottom: 10px">
                <input
                  v-model="buyForm.remark"
                  class="field-input"
                  style="font-size: 16px"
                  placeholder="订单备注（如：到店时间、存柜层位偏好等）"
                />
              </div>

              <!-- 储值或积分直结需输入6位支付密码 -->
              <div v-if="buyForm.payChannel === 'BALANCE' || buyForm.payChannel === 'POINTS'" style="margin-bottom: 10px">
                <span class="field-label">6位安全支付密码</span>
                <input
                  v-model="buyForm.payPassword"
                  type="password"
                  inputmode="numeric"
                  maxlength="6"
                  autocomplete="off"
                  class="field-input"
                  style="font-size: 16px"
                  placeholder="请输入6位数字支付密码确认购买"
                />
              </div>

              <div
                v-else
                style="font-size: 11px; color: var(--ink-muted); margin-bottom: 10px; line-height: 1.5"
              >
                注：提交后将生成线上购藏支付单，会所财务/收银核对收款（或商户回调确认）后立即完成出货/入窖。
              </div>

              <!-- 价格核算明细 -->
              <div
                style="
                  padding: 9px 12px;
                  border-radius: 6px;
                  background: #12100d;
                  border: 1px solid rgba(197, 160, 89, 0.16);
                  font-size: 12px;
                  margin-bottom: 12px;
                "
              >
                <template v-if="buyForm.payChannel === 'POINTS'">
                  <div style="display: flex; justify-content: space-between; align-items: center">
                    <span style="color: var(--ink-secondary)">所需兑换积分</span>
                    <span style="font-family: var(--font-num); font-size: 16px; font-weight: 700; color: var(--brass-light)">
                      {{ (Number(selectedProduct.points_price || 0) * buyForm.quantity).toLocaleString() }} 分
                    </span>
                  </div>
                </template>
                <template v-else>
                  <div style="display: flex; justify-content: space-between; color: var(--ink-secondary)">
                    <span>藏品总额</span>
                    <span style="font-family: var(--font-num)">¥{{ singleRawTotal.toLocaleString() }}</span>
                  </div>
                  <div
                    v-if="singlePreview && singlePreview.pointsDeductAmount > 0"
                    style="display: flex; justify-content: space-between; color: var(--brass); margin-top: 3px"
                  >
                    <span>积分抵扣 ({{ singlePreview.pointsUsed }} 分)</span>
                    <span style="font-family: var(--font-num)">-¥{{ singlePreview.pointsDeductAmount.toLocaleString() }}</span>
                  </div>
                  <div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 5px; padding-top: 5px; border-top: 1px dashed rgba(197, 160, 89, 0.16)">
                    <span style="color: var(--ink-light); font-weight: 600">应付金额</span>
                    <span style="font-family: var(--font-num); font-size: 17px; font-weight: 700; color: var(--brass-light)">
                      ¥{{ singlePayableAmount.toLocaleString() }}
                    </span>
                  </div>
                </template>
              </div>

              <div v-if="buyError" style="color: #e06c5e; font-size: 12px; margin-bottom: 10px">
                {{ buyError }}
              </div>

              <div style="display: flex; gap: 10px">
                <button
                  class="btn-ghost"
                  style="flex: 1; padding: 11px; font-size: 12px"
                  :disabled="buySubmitting"
                  @click="addCurrentToCart"
                >
                  加入购藏袋
                </button>
                <button
                  class="btn-brass"
                  style="flex: 1.5; padding: 11px; font-size: 12px"
                  :disabled="buySubmitting"
                  @click="submitSinglePurchase"
                >
                  {{
                    buySubmitting
                      ? '处理中...'
                      : buyForm.payChannel === 'POINTS'
                      ? '确认积分兑领'
                      : buyForm.payChannel === 'BALANCE'
                      ? `储值支付 ¥${singlePayableAmount.toLocaleString()}`
                      : `提交${buyForm.payChannel === 'WECHAT' ? '微信' : '支付宝'}购藏单`
                  }}
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- 弹窗2：购藏清单购物车结算 -->
    <div v-if="showCartModal" class="modal-mask" @click.self="showCartModal = false">
      <div class="modal-panel" style="position: relative">
        <button
          class="btn-ghost"
          style="position: absolute; top: 14px; right: 14px; padding: 3px 9px; font-size: 12px"
          @click="showCartModal = false"
        >
          ✕
        </button>

        <div class="section-header" style="padding-right: 36px">
          <span class="section-title-cn">购藏清单结算</span>
          <span class="section-sub-en">COLLECTION BAG</span>
        </div>

        <div v-if="cart.length === 0" class="empty-state">购藏袋暂无品项</div>

        <div v-else>
          <div
            v-for="(ci, idx) in cart"
            :key="ci.productId"
            style="padding: 10px 0; border-bottom: 1px dashed rgba(197, 160, 89, 0.16)"
          >
            <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px">
              <span style="font-family: var(--font-serif); font-size: 14px; color: var(--ink-light); font-weight: 600">
                {{ ci.name }}
              </span>
              <span style="font-family: var(--font-num); font-size: 14px; color: var(--brass-light)">
                ¥{{ (ci.price * ci.quantity).toLocaleString() }}
              </span>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap">
              <select
                v-model="ci.consumeMode"
                class="field-input"
                style="width: auto; padding: 5px 8px; font-size: 12px"
              >
                <option v-if="ci.supportCustody" value="INTO_CUSTODY">存入私藏</option>
                <option value="TAKEAWAY">礼盒自提</option>
                <option value="IN_STORE">到店品鉴</option>
              </select>

              <div style="display: flex; align-items: center; gap: 6px">
                <button class="btn-ghost" style="padding: 3px 9px; font-size: 13px" @click="updateCartQty(idx, -1)">-</button>
                <span style="font-family: var(--font-num); font-size: 13px; min-width: 22px; text-align: center">{{ ci.quantity }}</span>
                <button class="btn-ghost" style="padding: 3px 9px; font-size: 13px" @click="updateCartQty(idx, 1)">+</button>
                <button class="btn-ghost" style="padding: 3px 8px; font-size: 11px; color: #d96b5c" @click="cart.splice(idx, 1)">移除</button>
              </div>
            </div>
          </div>

          <div v-if="!isLoggedIn" style="margin-top: 14px">
            <button
              class="btn-brass"
              style="width: 100%; padding: 12px"
              @click="showCartModal = false; $emit('open-auth', 'LOGIN')"
            >
              登录会籍后统一结算 (¥{{ cartTotalAmount.toLocaleString() }})
            </button>
          </div>

          <div v-else style="margin-top: 14px">
            <span class="field-label">结算支付通道</span>
            <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 10px">
              <div
                @click="cartForm.payChannel = 'BALANCE'"
                style="padding: 8px; border-radius: 6px; cursor: pointer; border: 1px solid; text-align: center; font-size: 11.5px"
                :style="{
                  borderColor: cartForm.payChannel === 'BALANCE' ? 'var(--brass)' : 'rgba(197,160,89,0.18)',
                  color: cartForm.payChannel === 'BALANCE' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                }"
              >
                储值余额
              </div>
              <div
                @click="cartForm.payChannel = 'WECHAT'"
                style="padding: 8px; border-radius: 6px; cursor: pointer; border: 1px solid; text-align: center; font-size: 11.5px"
                :style="{
                  borderColor: cartForm.payChannel === 'WECHAT' ? 'var(--brass)' : 'rgba(197,160,89,0.18)',
                  color: cartForm.payChannel === 'WECHAT' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                }"
              >
                微信支付
              </div>
              <div
                @click="cartForm.payChannel = 'ALIPAY'"
                style="padding: 8px; border-radius: 6px; cursor: pointer; border: 1px solid; text-align: center; font-size: 11.5px"
                :style="{
                  borderColor: cartForm.payChannel === 'ALIPAY' ? 'var(--brass)' : 'rgba(197,160,89,0.18)',
                  color: cartForm.payChannel === 'ALIPAY' ? 'var(--brass-light)' : 'var(--ink-secondary)',
                }"
              >
                支付宝
              </div>
            </div>

            <div style="margin-bottom: 10px">
              <input
                v-model="cartForm.remark"
                class="field-input"
                style="font-size: 16px"
                placeholder="统一备注（选填）"
              />
            </div>

            <div v-if="cartForm.payChannel === 'BALANCE'" style="margin-bottom: 10px">
              <span class="field-label">6位安全支付密码（可用储值 ¥{{ Number(member?.totalBalance || 0).toLocaleString() }}）</span>
              <input
                v-model="cartForm.payPassword"
                type="password"
                inputmode="numeric"
                maxlength="6"
                autocomplete="off"
                class="field-input"
                style="font-size: 16px"
                placeholder="请输入6位支付密码"
              />
            </div>

            <div v-if="cartError" style="color: #e06c5e; font-size: 12px; margin-bottom: 10px">
              {{ cartError }}
            </div>

            <button
              class="btn-brass"
              style="width: 100%; padding: 12px"
              :disabled="cartSubmitting"
              @click="submitCartOrder"
            >
              {{
                cartSubmitting
                  ? '正在提交结算...'
                  : cartForm.payChannel === 'BALANCE'
                  ? `储值确认付款 ¥${cartTotalAmount.toLocaleString()}`
                  : `提交${cartForm.payChannel === 'WECHAT' ? '微信' : '支付宝'}购藏单 ¥${cartTotalAmount.toLocaleString()}`
              }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { clientApi } from '../api';

const props = defineProps<{
  member?: any;
  overview?: any;
  clubSettings?: any;
  publicProducts?: any[];
  publicCategories?: any[];
  publicVenues?: any[];
  gatewayStatus?: any;
  isLoggedIn?: boolean;
}>();

const emit = defineEmits(['navigate', 'open-qr', 'open-auth', 'refresh']);

const diningVenues = computed(() =>
  (props.publicVenues || []).filter((v) => v.has_dining_table === 1)
);
const mahjongVenues = computed(() =>
  (props.publicVenues || []).filter((v) => v.has_mahjong_table === 1)
);

const displayVenues = computed(() => {
  const list = props.publicVenues || [];
  if (list.length > 0) return list;
  return [
    {
      id: 'fallback-dining',
      name: '私房雅宴包厢',
      has_dining_table: 1,
      has_mahjong_table: 1,
      min_advance_days_for_dining: 1,
      max_guests: 12,
      package_price: 0,
      description: '私房菜大圆桌 + 静音红木棋牌桌 · 须提前一日定制主厨忌口谱与侍酒',
    },
    {
      id: 'fallback-mahjong',
      name: '独立棋牌茶叙室',
      has_dining_table: 0,
      has_mahjong_table: 1,
      min_advance_days_for_dining: 0,
      max_guests: 6,
      package_price: 0,
      description: '独立私密茶叙与棋牌空间 · 配静音自动麻将机及功夫茶台',
    },
  ];
});

function chineseNumeral(idx: number): string {
  const nums = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾'];
  return nums[idx] || String(idx + 1).padStart(2, '0');
}

function venueCategoryLabel(v: any): string {
  if (v.has_dining_table === 1 && v.has_mahjong_table === 1) return '餐饮 · 棋牌包房';
  if (v.has_dining_table === 1) return '私宴餐饮包房';
  return '独立棋牌雅室';
}

const fallbackCollectionTabs = [
  { key: 'CIGAR', label: '雪茄' },
  { key: 'WINE', label: '佳酿' },
  { key: 'TEA', label: '名茶' },
  { key: 'GIFT', label: '雅礼' },
];

const homeCategoryDefs = computed(() => {
  const cats = props.publicCategories || [];
  if (cats.length > 0) {
    return cats
      .filter((c) => c.is_active === 1 && c.category_type !== 'SERVICE' && c.show_in_home === 1)
      .map((c) => ({
        key: c.code,
        label: c.short_name || c.name,
        fullName: c.name,
      }));
  }
  return fallbackCollectionTabs.map((t) => ({ ...t, fullName: t.label }));
});

const activeCollectionTab = ref<string>('CIGAR');

const visibleCategoryKeySet = computed(() => new Set(homeCategoryDefs.value.map((c) => c.key)));

const collectionProducts = computed(() =>
  (props.publicProducts || []).filter((p) => visibleCategoryKeySet.value.has(p.category))
);

const visibleCollectionTabs = computed(() =>
  homeCategoryDefs.value.filter(
    (t) => ['CIGAR', 'WINE', 'TEA'].includes(t.key) || countByCategory(t.key) > 0
  )
);

watch(
  visibleCollectionTabs,
  (tabs) => {
    if (tabs.length > 0 && !tabs.some((t) => t.key === activeCollectionTab.value)) {
      activeCollectionTab.value = tabs[0].key;
    }
  },
  { immediate: true }
);

const collectionTotalCount = computed(() => collectionProducts.value.length);

function countByCategory(cat: string): number {
  return collectionProducts.value.filter((p) => p.category === cat).length;
}

const activeTabProducts = computed(() =>
  collectionProducts.value.filter((p) => p.category === activeCollectionTab.value)
);

function categoryLabel(cat: string): string {
  const found = (props.publicCategories || []).find((c) => c.code === cat);
  if (found?.name) return found.name;
  const map: Record<string, string> = {
    TEA: '古树名茶',
    WINE: '佳酿窖藏',
    CIGAR: '古巴雪茄',
    GIFT: '积分雅礼',
    DINING: '私房雅宴',
    MAHJONG: '棋牌茶叙',
  };
  return map[cat] || cat;
}

// ======================================================
// 在线购藏详情弹窗与购物车状态
// ======================================================
type ConsumeMode = 'INTO_CUSTODY' | 'TAKEAWAY' | 'IN_STORE';
type PayChannelType = 'BALANCE' | 'WECHAT' | 'ALIPAY' | 'POINTS';

const pointsRule = ref<any>({ is_active: 1, points_to_rmb_rate: 0.1, max_deduct_percent: 0.3 });
const selectedProduct = ref<any>(null);
const buyForm = ref<{
  quantity: number;
  consumeMode: ConsumeMode;
  payChannel: PayChannelType;
  pointsToUse: number;
  remark: string;
  payPassword: string;
}>({
  quantity: 1,
  consumeMode: 'INTO_CUSTODY',
  payChannel: 'BALANCE',
  pointsToUse: 0,
  remark: '',
  payPassword: '',
});
const singlePreview = ref<any>(null);
const buySubmitting = ref(false);
const buyError = ref('');
const orderReceipt = ref<any>(null);

interface CartItem {
  productId: number;
  name: string;
  price: number;
  unit: string;
  stockQty: number;
  supportCustody: boolean;
  quantity: number;
  consumeMode: ConsumeMode;
}

const cart = ref<CartItem[]>([]);
const showCartModal = ref(false);
const cartForm = ref<{
  payChannel: 'BALANCE' | 'WECHAT' | 'ALIPAY';
  remark: string;
  payPassword: string;
}>({
  payChannel: 'BALANCE',
  remark: '',
  payPassword: '',
});
const cartSubmitting = ref(false);
const cartError = ref('');

const cartTotalCount = computed(() => cart.value.reduce((s, i) => s + i.quantity, 0));
const cartTotalAmount = computed(() =>
  Number(cart.value.reduce((s, i) => s + Number(i.price || 0) * i.quantity, 0).toFixed(2))
);

const singleRawTotal = computed(() =>
  Number(((Number(selectedProduct.value?.price || 0)) * buyForm.value.quantity).toFixed(2))
);

const singlePayableAmount = computed(() => {
  if (singlePreview.value && typeof singlePreview.value.payableAmount === 'number') {
    return singlePreview.value.payableAmount;
  }
  return singleRawTotal.value;
});

const canUsePointsDeduct = computed(() => {
  return (
    pointsRule.value?.is_active === 1 &&
    Number(pointsRule.value?.points_to_rmb_rate || 0) > 0 &&
    Number(pointsRule.value?.max_deduct_percent || 0) > 0 &&
    Number(props.member?.pointsBalance || 0) > 0 &&
    singleRawTotal.value > 0
  );
});

async function refreshSinglePreview() {
  if (!selectedProduct.value || !props.isLoggedIn || !props.member?.id) {
    singlePreview.value = null;
    return;
  }
  if (buyForm.value.payChannel === 'POINTS') {
    singlePreview.value = null;
    return;
  }
  try {
    singlePreview.value = await clientApi.previewOrder({
      memberId: props.member.id,
      orderType: 'PRODUCT_BUY',
      items: [
        {
          productId: selectedProduct.value.id,
          quantity: buyForm.value.quantity,
          consumeMode: buyForm.value.consumeMode,
        },
      ],
      pointsToUse: Math.max(0, Number(buyForm.value.pointsToUse || 0)),
      payChannel: buyForm.value.payChannel,
    });
  } catch {
    singlePreview.value = null;
  }
}

watch(
  () => [selectedProduct.value?.id, buyForm.value.quantity, buyForm.value.consumeMode, buyForm.value.payChannel, buyForm.value.pointsToUse, props.isLoggedIn],
  () => {
    refreshSinglePreview();
  }
);

function openProductDetail(item: any) {
  selectedProduct.value = item;
  orderReceipt.value = null;
  buyError.value = '';
  const hasPrice = Number(item.price || 0) > 0;
  const hasPoints = Number(item.points_price || 0) > 0;
  buyForm.value = {
    quantity: 1,
    consumeMode: item.support_custody === 1 ? 'INTO_CUSTODY' : 'TAKEAWAY',
    payChannel: !hasPrice && hasPoints ? 'POINTS' : 'BALANCE',
    pointsToUse: 0,
    remark: '',
    payPassword: '',
  };
  refreshSinglePreview();
}

function closeProductModal() {
  selectedProduct.value = null;
  orderReceipt.value = null;
  buyError.value = '';
}

function changeBuyQty(delta: number) {
  if (!selectedProduct.value) return;
  const max = Math.max(1, Number(selectedProduct.value.stock_qty || 1));
  buyForm.value.quantity = Math.min(max, Math.max(1, buyForm.value.quantity + delta));
}

function selectBuyChannel(ch: PayChannelType) {
  buyForm.value.payChannel = ch;
  buyError.value = '';
  if (ch === 'POINTS') {
    buyForm.value.pointsToUse = 0;
  }
}

function applyMaxPointsSingle() {
  const rate = Number(pointsRule.value?.points_to_rmb_rate || 0);
  const maxPct = Number(pointsRule.value?.max_deduct_percent || 0);
  if (rate <= 0 || maxPct <= 0) return;
  const maxMoney = singleRawTotal.value * maxPct;
  const maxByOrder = Math.floor(maxMoney / rate);
  const avail = Number(props.member?.pointsBalance || 0);
  buyForm.value.pointsToUse = Math.max(0, Math.min(avail, maxByOrder));
}

function channelDisplayLabel(ch: string): string {
  const map: Record<string, string> = {
    BALANCE: '会籍储值余额',
    WECHAT: '微信支付',
    ALIPAY: '支付宝支付',
    POINTS: '积分全额兑领',
  };
  return map[ch] || ch;
}

async function submitSinglePurchase() {
  if (!selectedProduct.value || !props.member?.id) return;
  buyError.value = '';
  const ch = buyForm.value.payChannel;

  if (ch === 'BALANCE' && Number(props.member?.totalBalance || 0) < singlePayableAmount.value) {
    buyError.value = `会籍储值余额不足（可用 ¥${Number(props.member?.totalBalance || 0).toLocaleString()}，实付 ¥${singlePayableAmount.value.toLocaleString()}），请切换微信/支付宝或先往个人中心储值`;
    return;
  }

  if ((ch === 'BALANCE' || ch === 'POINTS') && !/^\d{6}$/.test(String(buyForm.value.payPassword || '').trim())) {
    buyError.value = '请输入6位数字安全支付密码确认结算';
    return;
  }

  buySubmitting.value = true;
  try {
    const items = [
      {
        productId: selectedProduct.value.id,
        quantity: buyForm.value.quantity,
        consumeMode: buyForm.value.consumeMode,
      },
    ];

    if (ch === 'WECHAT' || ch === 'ALIPAY') {
      const res = await clientApi.createOnlineOrder({
        memberId: props.member.id,
        items,
        pointsToUse: Math.max(0, Number(buyForm.value.pointsToUse || 0)),
        payChannel: ch,
        remark: buyForm.value.remark.trim() || undefined,
      });
      orderReceipt.value = {
        isPendingOnline: true,
        title: '线上购藏支付单已生成',
        orderNo: res.online_order_no,
        summary: `${selectedProduct.value.name} × ${buyForm.value.quantity}`,
        channelLabel: channelDisplayLabel(ch),
        pointsUsed: res.points_used || 0,
        pointsDeductAmount: res.points_deduct_amount || 0,
        payableAmount: res.payable_amount,
        detailTip:
          buyForm.value.consumeMode === 'INTO_CUSTODY'
            ? '待收银核实收款或商户回调确认后，藏品将自动转入您的「私藏」窖仓。'
            : '待收银核实收款或商户回调确认后，会所执事即为您备妥礼品/雅席。',
      };
    } else {
      const res = await clientApi.placeMemberOrder({
        memberId: props.member.id,
        orderType: ch === 'POINTS' ? 'POINTS_EXCHANGE' : 'PRODUCT_BUY',
        items,
        pointsToUse: ch === 'POINTS' ? 0 : Math.max(0, Number(buyForm.value.pointsToUse || 0)),
        payChannel: ch,
        payPassword: buyForm.value.payPassword.trim(),
        remark: buyForm.value.remark.trim() || undefined,
      });
      orderReceipt.value = {
        isPendingOnline: false,
        title: ch === 'POINTS' ? '积分雅礼兑领成功' : '在线购藏结算成功',
        orderNo: res.order?.order_no,
        summary: `${selectedProduct.value.name} × ${buyForm.value.quantity}`,
        channelLabel: channelDisplayLabel(ch),
        pointsUsed: res.order?.points_used || 0,
        pointsDeductAmount: res.order?.points_deduct_amount || 0,
        payableAmount: res.order?.balance_paid_amount || 0,
        detailTip:
          buyForm.value.consumeMode === 'INTO_CUSTODY'
            ? '藏品已即时建档转入您的「私藏」窖仓 / 恒温雪茄柜，欢迎前往查验。'
            : '消费账单已归档，会所执事已同步收到备货/迎候提醒。',
      };
    }
    buyForm.value.payPassword = '';
    emit('refresh');
  } catch (err: any) {
    buyError.value = err.message || '下单失败，请稍后重试';
  } finally {
    buySubmitting.value = false;
  }
}

function goToVaultFromReceipt() {
  closeProductModal();
  emit('navigate', 'vault');
}

function addCurrentToCart() {
  if (!selectedProduct.value) return;
  const p = selectedProduct.value;
  const stock = Number(p.stock_qty || 0);
  if (stock <= 0) return;
  const existing = cart.value.find((i) => i.productId === p.id);
  if (existing) {
    existing.quantity = Math.min(stock, existing.quantity + buyForm.value.quantity);
    existing.consumeMode = buyForm.value.consumeMode;
  } else {
    cart.value.push({
      productId: p.id,
      name: p.name,
      price: Number(p.price || 0),
      unit: p.unit || '件',
      stockQty: stock,
      supportCustody: p.support_custody === 1,
      quantity: buyForm.value.quantity,
      consumeMode: buyForm.value.consumeMode,
    });
  }
  closeProductModal();
}

function updateCartQty(idx: number, delta: number) {
  const item = cart.value[idx];
  if (!item) return;
  const next = item.quantity + delta;
  if (next <= 0) {
    cart.value.splice(idx, 1);
  } else {
    item.quantity = Math.min(item.stockQty, next);
  }
}

function clearCart() {
  cart.value = [];
  showCartModal.value = false;
}

function openCartModal() {
  cartError.value = '';
  cartForm.value.payPassword = '';
  showCartModal.value = true;
}

async function submitCartOrder() {
  if (!props.member?.id || cart.value.length === 0) return;
  cartError.value = '';
  const ch = cartForm.value.payChannel;

  if (ch === 'BALANCE') {
    if (Number(props.member?.totalBalance || 0) < cartTotalAmount.value) {
      cartError.value = `会籍储值余额不足（可用 ¥${Number(props.member?.totalBalance || 0).toLocaleString()}），请改选微信/支付宝或先储值`;
      return;
    }
    if (!/^\d{6}$/.test(String(cartForm.value.payPassword || '').trim())) {
      cartError.value = '请输入6位数字安全支付密码确认结算';
      return;
    }
  }

  cartSubmitting.value = true;
  try {
    const items = cart.value.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
      consumeMode: i.consumeMode,
    }));

    if (ch === 'WECHAT' || ch === 'ALIPAY') {
      const res = await clientApi.createOnlineOrder({
        memberId: props.member.id,
        items,
        payChannel: ch,
        remark: cartForm.value.remark.trim() || undefined,
      });
      cart.value = [];
      showCartModal.value = false;
      emit('refresh');
      alert(`线上购藏单 ${res.online_order_no} 已生成（${channelDisplayLabel(ch)} ¥${Number(res.payable_amount).toLocaleString()}），待核实收款后即时入库/备货。可在「私藏 → 购藏消费录」查看进度。`);
    } else {
      const res = await clientApi.placeMemberOrder({
        memberId: props.member.id,
        orderType: 'PRODUCT_BUY',
        items,
        payChannel: 'BALANCE',
        payPassword: cartForm.value.payPassword.trim(),
        remark: cartForm.value.remark.trim() || undefined,
      });
      const hasCustody = (res.createdCustodies?.length || 0) > 0 || (res.createdCigars?.length || 0) > 0;
      cart.value = [];
      showCartModal.value = false;
      cartForm.value.payPassword = '';
      emit('refresh');
      alert(`购藏结算成功！订单号 ${res.order?.order_no}${hasCustody ? '，选定寄养藏品已自动存入「私藏」窖仓' : ''}`);
    }
  } catch (err: any) {
    cartError.value = err.message || '结算失败';
  } finally {
    cartSubmitting.value = false;
  }
}

onMounted(async () => {
  try {
    const rule = await clientApi.getPointsRule();
    if (rule) pointsRule.value = rule;
  } catch {
    // ignore
  }
});
</script>
