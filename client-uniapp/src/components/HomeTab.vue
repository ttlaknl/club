<template>
  <div>
    <!-- 东方隐奢私宅 · 岁时雅集横幅（不展示个人余额与隐私资产） -->
    <div class="heirloom-card" style="padding: 22px 20px">
      <div style="display: flex; justify-content: space-between; align-items: flex-start">
        <div>
          <div style="display: flex; align-items: center; gap: 8px">
            <span class="seal-badge">{{ clubSettings?.hero_badge || '岁时雅集' }}</span>
            <span style="font-family: var(--font-num); font-size: 11px; letter-spacing: 2.5px; color: var(--brass)">
              {{ clubSettings?.club_subtitle || 'LANTING MANOR' }}
            </span>
          </div>
          <div
            style="
              font-family: var(--font-serif);
              font-size: 21px;
              font-weight: 600;
              color: var(--ink-light);
              margin-top: 12px;
              letter-spacing: 2px;
            "
          >
            {{ clubSettings?.hero_title || '大隐于市 · 盛筵待知音' }}
          </div>
        </div>

        <button class="btn-ghost" style="padding: 7px 12px; font-size: 11px" @click="$emit('open-qr')">
          出示会员码
        </button>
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
          justify-content: space-between;
          align-items: center;
        "
      >
        <span style="font-size: 11px; color: var(--brass)">
          今日执事值守 · 营业时段 {{ clubSettings?.open_hours || '11:00 - 23:30' }}
        </span>
        <div style="display: flex; gap: 8px">
          <button
            class="btn-ghost"
            style="padding: 5px 11px; font-size: 11px"
            @click="$emit('navigate', 'profile')"
          >
            个人中心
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

    <!-- 四大核心业态 · 建筑美学宫格 -->
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px">
      <div
        class="lacquer-card"
        style="margin-top: 0; padding: 16px; cursor: pointer; position: relative"
        @click="$emit('navigate', 'booking')"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-family: var(--font-serif); font-size: 11px; color: var(--brass); letter-spacing: 2px">壹 · 膳席</span>
          <span class="seal-badge" style="font-size: 9px; padding: 1px 5px">仅设一席</span>
        </div>
        <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; margin-top: 8px; letter-spacing: 1px">
          澜庭私房雅宴
        </div>
        <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 4px; line-height: 1.5">
          须提前一日定制 · 专享主厨忌口谱与侍酒醒酒
        </div>
      </div>

      <div
        class="lacquer-card"
        style="margin-top: 0; padding: 16px; cursor: pointer"
        @click="$emit('navigate', 'booking')"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-family: var(--font-serif); font-size: 11px; color: var(--brass); letter-spacing: 2px">贰 · 对弈</span>
          <span class="brass-badge" style="font-size: 9px; padding: 1px 5px">共设两席</span>
        </div>
        <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; margin-top: 8px; letter-spacing: 1px">
          竹韵茗战棋牌
        </div>
        <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 4px; line-height: 1.5">
          含餐厅连带共设两席 · 功夫茶席侍奉
        </div>
      </div>

      <div
        class="lacquer-card"
        style="margin-top: 0; padding: 16px; cursor: pointer"
        @click="$emit('navigate', 'vault')"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-family: var(--font-serif); font-size: 11px; color: var(--brass); letter-spacing: 2px">叁 · 窖藏</span>
          <span style="font-family: var(--font-num); font-size: 11px; color: var(--ink-muted)">CELLAR</span>
        </div>
        <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; margin-top: 8px; letter-spacing: 1px">
          岁月名茶佳酿
        </div>
        <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 4px; line-height: 1.5">
          古树茶仓与恒温酒窖 · 分次核销留影
        </div>
      </div>

      <div
        class="lacquer-card"
        style="margin-top: 0; padding: 16px; cursor: pointer"
        @click="$emit('navigate', 'vault')"
      >
        <div style="display: flex; justify-content: space-between; align-items: center">
          <span style="font-family: var(--font-serif); font-size: 11px; color: var(--brass); letter-spacing: 2px">肆 · 醇化</span>
          <span style="font-family: var(--font-num); font-size: 11px; color: var(--ink-muted)">HUMIDOR</span>
        </div>
        <div style="font-family: var(--font-serif); font-size: 16px; font-weight: 600; margin-top: 8px; letter-spacing: 1px">
          雪松木雪茄吧
        </div>
        <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 4px; line-height: 1.5">
          专属私柜寄养养护 · 私人侍茄品鉴手账
        </div>
      </div>
    </div>

    <!-- 西班牙雪松恒温雪茄房实时遥测 -->
    <div class="lacquer-card" v-if="overview.cigars?.length">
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

    <!-- 近期预约席位凭证（宣纸质感） -->
    <div class="parchment-card" v-if="overview.bookings?.length">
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
</template>

<script setup lang="ts">
defineProps<{ member: any; overview: any; clubSettings?: any }>();
defineEmits(['navigate', 'open-qr']);
</script>
