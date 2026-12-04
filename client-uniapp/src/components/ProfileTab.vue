<template>
  <div>
    <!-- 图一移入个人中心：传世黑金会籍主卡（不展示手机号码） -->
    <div class="heirloom-card" :data-watermark="clubSettings?.club_name || '瀾庭'">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px">
        <div style="display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1">
          <span class="seal-badge">{{ member.level === 'BLACK' ? '黑金创始' : '尊享金卡' }}</span>
          <span
            style="
              font-family: var(--font-num);
              font-size: 11px;
              letter-spacing: 1.5px;
              color: var(--brass);
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            "
          >
            NO. {{ member.memberNo }}
          </span>
        </div>

        <button class="btn-ghost" style="padding: 6px 10px; font-size: 11px" @click="$emit('open-qr')">
          出示动态会员码
        </button>
      </div>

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
        {{ member.name }}
        <span style="font-size: 12px; font-weight: 400; color: var(--ink-secondary); margin-left: 6px">
          {{ profileForm.honorific || '阁下' }}
        </span>
      </div>

      <!-- 资产核心指标 -->
      <div
        style="
          display: grid;
          grid-template-columns: 1.3fr 1fr 1fr;
          gap: 12px;
          margin-top: 22px;
          padding-top: 16px;
          border-top: 1px solid rgba(197, 160, 89, 0.18);
        "
      >
        <div style="cursor: pointer" @click="panel = 'recharge'">
          <div style="font-size: 11px; color: var(--ink-secondary); letter-spacing: 1px">储值结余 (CNY)</div>
          <div style="font-family: var(--font-num); font-size: 22px; font-weight: 600; color: var(--brass-light); margin-top: 3px">
            ¥{{ Number(member.totalBalance || 0).toLocaleString() }}
          </div>
        </div>
        <div style="cursor: pointer" @click="panel = 'referral'">
          <div style="font-size: 11px; color: var(--ink-secondary); letter-spacing: 1px">引荐礼遇分</div>
          <div style="font-family: var(--font-num); font-size: 22px; font-weight: 600; color: var(--ink-light); margin-top: 3px">
            {{ Number(member.pointsBalance || 0).toLocaleString() }}
          </div>
        </div>
        <div>
          <div style="font-size: 11px; color: var(--ink-secondary); letter-spacing: 1px">私藏酒茶/雪茄</div>
          <div style="font-family: var(--font-num); font-size: 22px; font-weight: 600; color: var(--ink-light); margin-top: 3px">
            {{ overview.custodies?.length || 0 }}<span style="font-size: 13px; color: var(--ink-muted)"> / </span>{{ overview.cigars?.length || 0 }}
          </div>
        </div>
      </div>

      <!-- 快捷储值与转赠条 -->
      <div
        style="
          margin-top: 16px;
          padding-top: 12px;
          border-top: 1px dashed rgba(197, 160, 89, 0.14);
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        "
      >
        <span style="font-size: 11px; color: var(--ink-secondary)">
          本金 ¥{{ Number(member.balancePrincipal || 0).toLocaleString() }} · 礼赠金 ¥{{ Number(member.balanceBonus || 0).toLocaleString() }}
        </span>
        <div style="display: flex; gap: 8px">
          <button
            class="btn-ghost"
            style="padding: 5px 11px; font-size: 11px"
            @click="panel = 'transfer'"
          >
            资产礼赠
          </button>
          <button
            class="btn-brass"
            style="padding: 5px 12px; font-size: 11px"
            @click="panel = 'recharge'"
          >
            立即储值
          </button>
        </div>
      </div>
    </div>

    <!-- 个人中心五大模块分栏 -->
    <div class="segmented-bar profile-subtabs" style="margin-top: 16px">
      <div class="segment-item" :class="{ active: panel === 'recharge' }" @click="panel = 'recharge'">
        储值账单
      </div>
      <div class="segment-item" :class="{ active: panel === 'referral' }" @click="panel = 'referral'">
        挚友引荐
      </div>
      <div class="segment-item" :class="{ active: panel === 'transfer' }" @click="panel = 'transfer'">
        资产礼赠
      </div>
      <div class="segment-item" :class="{ active: panel === 'profile' }" @click="panel = 'profile'">
        个人资料
      </div>
      <div class="segment-item" :class="{ active: panel === 'security' }" @click="panel = 'security'">
        密码与安全
      </div>
    </div>

    <!-- 1. 尊享在线储值与资金账本 -->
    <div v-if="panel === 'recharge'">
      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">会籍尊享在线储值</span>
          <span class="section-sub-en">MEMBER TOP-UP</span>
        </div>

        <div class="recharge-tiers-grid">
          <div
            v-for="tier in rechargeTiers"
            :key="tier.principal"
            @click="selectTier(tier)"
            style="
              padding: 14px 12px;
              border-radius: 8px;
              cursor: pointer;
              border: 1px solid;
              position: relative;
              transition: all 0.2s;
            "
            :style="{
              borderColor: selectedPrincipal === tier.principal && !useCustomAmount ? 'var(--brass)' : 'rgba(197,160,89,0.16)',
              background: selectedPrincipal === tier.principal && !useCustomAmount ? 'rgba(197,160,89,0.14)' : '#110f0c',
            }"
          >
            <span
              v-if="tier.badge"
              class="seal-badge"
              style="position: absolute; top: 8px; right: 8px; font-size: 9px; padding: 1px 5px"
            >
              {{ tier.badge }}
            </span>
            <div style="font-family: var(--font-num); font-size: 20px; font-weight: 700; color: var(--ink-light)">
              ¥{{ tier.principal.toLocaleString() }}
            </div>
            <div style="font-size: 11px; color: var(--brass-light); margin-top: 4px">
              尊享礼赠 ¥{{ tier.bonus.toLocaleString() }}
            </div>
            <div style="font-size: 10px; color: var(--ink-muted); margin-top: 2px">{{ tier.desc }}</div>
          </div>
        </div>

        <!-- 自定义金额 -->
        <div style="margin-bottom: 14px">
          <span class="field-label">或其他自定义储值金额 (CNY)</span>
          <input
            v-model.number="customAmount"
            type="number"
            min="1000"
            step="1000"
            class="field-input"
            placeholder="输入自定义储值本金（满10,000享阶梯礼赠）"
            @focus="useCustomAmount = true"
          />
        </div>

        <!-- 支付渠道 -->
        <div style="margin-bottom: 16px">
          <span class="field-label">选择支付通道</span>
          <div class="form-two-col">
            <div
              @click="payChannel = 'WECHAT'"
              style="padding: 10px 12px; border-radius: 6px; cursor: pointer; border: 1px solid; text-align: center; font-size: 12px"
              :style="{
                borderColor: payChannel === 'WECHAT' ? 'var(--brass)' : 'rgba(197,160,89,0.16)',
                color: payChannel === 'WECHAT' ? 'var(--brass-light)' : 'var(--ink-secondary)',
              }"
            >
              {{ gatewayStatus.wechatPay?.ready ? `微信支付 (${gatewayStatus.wechatPay.mode})` : '微信渠道（挂账/记账）' }}
            </div>
            <div
              @click="payChannel = 'ALIPAY'"
              style="padding: 10px 12px; border-radius: 6px; cursor: pointer; border: 1px solid; text-align: center; font-size: 12px"
              :style="{
                borderColor: payChannel === 'ALIPAY' ? 'var(--brass)' : 'rgba(197,160,89,0.16)',
                color: payChannel === 'ALIPAY' ? 'var(--brass-light)' : 'var(--ink-secondary)',
              }"
            >
              {{ gatewayStatus.alipay?.ready ? `支付宝 (${gatewayStatus.alipay.mode})` : '支付宝渠道（挂账/记账）' }}
            </div>
          </div>
          <div style="font-size: 10.5px; color: var(--ink-muted); margin-top: 6px">
            <template v-if="payChannel === 'WECHAT' && gatewayStatus.wechatPay?.ready">
              后台已配置微信支付商户参数（{{ gatewayStatus.wechatPay.mode }}）。
            </template>
            <template v-else-if="payChannel === 'ALIPAY' && gatewayStatus.alipay?.ready">
              后台已配置支付宝商户参数（{{ gatewayStatus.alipay.mode }}）。
            </template>
            <template v-else>
              注：提交后将生成待核销储值申请单，由会所财务/收银确认收款或接入正式商户回调后即时入账。
            </template>
          </div>
        </div>

        <button class="btn-brass" style="width: 100%; padding: 13px" @click="submitRecharge">
          提交储值申请 ¥{{ effectivePrincipal.toLocaleString() }}
          <span v-if="effectiveBonus > 0">（到账预计立得 ¥{{ (effectivePrincipal + effectiveBonus).toLocaleString() }}）</span>
        </button>
      </div>

      <!-- 储值申请进度 -->
      <div v-if="overview.rechargeRequests?.length" class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">线上储值申请进度</span>
          <span class="section-sub-en">TOP-UP REQUESTS</span>
        </div>
        <div
          v-for="r in overview.rechargeRequests"
          :key="r.id"
          style="padding: 9px 0; border-bottom: 1px solid rgba(197, 160, 89, 0.08); display: flex; justify-content: space-between; align-items: center"
        >
          <div>
            <div style="font-size: 13px; color: var(--ink-light)">
              ¥{{ Number(r.principal_amount).toLocaleString() }}（{{ r.payment_channel }}）
            </div>
            <div style="font-size: 11px; color: var(--ink-muted); margin-top: 2px">
              {{ r.request_no }} · {{ r.created_at }}
            </div>
          </div>
          <span
            class="seal-badge"
            :style="{
              background: r.status === 'CONFIRMED' ? 'rgba(74,185,118,0.2)' : r.status === 'REJECTED' ? 'rgba(224,108,96,0.2)' : 'rgba(197,160,89,0.2)',
              color: r.status === 'CONFIRMED' ? '#9de0b6' : r.status === 'REJECTED' ? '#e06c60' : 'var(--brass-light)',
            }"
          >
            {{ r.status === 'CONFIRMED' ? '已入账' : r.status === 'REJECTED' ? '已驳回' : '待核对' }}
          </span>
        </div>
      </div>

      <!-- 储值与消费资金流水 -->
      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">储值与消费账单明细</span>
          <span class="section-sub-en">WALLET LEDGER</span>
        </div>
        <div v-if="!overview.walletLogs?.length" style="font-size: 12px; color: var(--ink-muted); text-align: center; padding: 16px 0">
          暂无资金变动记录
        </div>
        <div
          v-for="w in overview.walletLogs"
          :key="w.id"
          style="padding: 10px 0; border-bottom: 1px solid rgba(197, 160, 89, 0.08); display: flex; justify-content: space-between; align-items: center"
        >
          <div>
            <div style="font-size: 13px; color: var(--ink-light)">{{ w.remark }}</div>
            <div style="font-size: 11px; color: var(--ink-muted); margin-top: 3px">
              {{ w.created_at }} · 结余 ¥{{ Number(w.balance_after).toLocaleString() }}
            </div>
          </div>
          <div
            style="font-family: var(--font-num); font-size: 16px; font-weight: 600"
            :style="{ color: w.principal_change + w.bonus_change >= 0 ? 'var(--brass-light)' : '#e0dcd3' }"
          >
            {{ w.principal_change + w.bonus_change >= 0 ? '+' : '' }}¥{{
              Number(w.principal_change + w.bonus_change).toLocaleString()
            }}
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 挚友引荐（专属引荐链接注册即绑定 + 严格一级引荐名录 + 积分兑礼） -->
    <div v-if="panel === 'referral'">
      <div class="parchment-card" style="margin-top: 14px; position: relative; overflow: hidden">
        <div style="display: flex; justify-content: space-between; align-items: flex-start">
          <div>
            <span class="seal-badge">{{ clubSettings?.club_name || '会所' }}雅集 · 引荐令</span>
            <div style="font-family: var(--font-serif); font-size: 18px; font-weight: 700; color: #1a1713; margin-top: 10px; letter-spacing: 1.5px">
              专属引荐链接与礼遇积分
            </div>
          </div>
          <div style="text-align: right">
            <div style="font-size: 10px; color: #7a6f5d">当前可用积分</div>
            <div style="font-family: var(--font-num); font-size: 22px; font-weight: 700; color: #8c6520">
              {{ Number(member.pointsBalance || 0).toLocaleString() }}
            </div>
          </div>
        </div>

        <div style="font-size: 12px; color: #4a4236; line-height: 1.65; margin-top: 10px">
          将下方专属引荐链接分享予挚友，挚友通过该链接完成注册即自动绑定为您的一级引荐宾客（亦支持会所后台由执事人工绑定）。挚友每次消费，阁下皆可按比例获赠礼遇积分。
        </div>

        <!-- 专属引荐链接展示框 -->
        <div
          style="
            margin-top: 14px;
            padding: 10px 12px;
            background: #e6decb;
            border: 1px solid #cbbd9f;
            border-radius: 6px;
          "
        >
          <div style="font-size: 10px; color: #6e6250; margin-bottom: 4px">您的专属引荐注册链接：</div>
          <div
            style="
              font-family: var(--font-num);
              font-size: 12px;
              color: #1a1713;
              word-break: break-all;
              font-weight: 600;
            "
          >
            {{ inviteUrl }}
          </div>
          <div style="margin-top: 10px">
            <button class="btn-brass" style="width: 100%; padding: 8px 10px; font-size: 12px" @click="copyInviteLink">
              复制专属引荐链接
            </button>
          </div>
        </div>
      </div>

      <!-- 我直接引荐之挚友（不显示手机号码，严格一级隔离） -->
      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">我引荐之挚友 ({{ referralData.directCount || 0 }} 位)</span>
          <span class="brass-badge">一级引荐礼遇</span>
        </div>

        <div v-if="!referralData.directFriends?.length" style="font-size: 12px; color: var(--ink-muted); padding: 14px 0; text-align: center">
          暂未引荐新会籍贵宾
        </div>

        <div
          v-for="f in referralData.directFriends"
          :key="f.id"
          style="
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 12px 0;
            border-bottom: 1px solid rgba(197, 160, 89, 0.1);
          "
        >
          <div>
            <div style="font-family: var(--font-serif); font-size: 14px; font-weight: 600; color: var(--ink-light)">
              {{ f.name }}
              <span class="brass-badge" style="margin-left: 6px; font-size: 9px">{{ f.level }}</span>
            </div>
            <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 3px">
              会籍号 {{ f.memberNo }} · 入席于 {{ f.joinedAt?.slice(0, 10) }}
            </div>
          </div>
          <div style="text-align: right">
            <div style="font-family: var(--font-num); font-size: 17px; font-weight: 600; color: var(--brass-light)">
              +{{ Number(f.contributedPoints || 0).toLocaleString() }}
            </div>
            <div style="font-size: 10px; color: var(--ink-muted)">累计回馈积分</div>
          </div>
        </div>
      </div>

      <!-- 积分雅礼兑领坊 -->
      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">积分雅礼兑领</span>
          <span class="section-sub-en">POINTS BOUTIQUE</span>
        </div>

        <div
          style="
            margin-bottom: 12px;
            padding: 8px 10px;
            border-radius: 6px;
            background: rgba(197, 160, 89, 0.08);
            border: 1px solid rgba(197, 160, 89, 0.2);
            font-size: 11px;
            color: #d8c7a3;
          "
        >
          <template v-if="Number(pointsRule.points_to_rmb_rate) > 0 && pointsRule.is_active !== 0">
            到店消费积分抵现：<strong>{{ pointsRule.points_to_rmb_rate }} 积分 = ¥1</strong>（单笔最高可抵消费额 {{ pointsRule.max_deduct_percent }}%）
          </template>
          <template v-else>
            当前到店消费积分抵现暂未开启，可直接使用积分全额兑领下方臻品。
          </template>
        </div>

        <form
          v-if="exchangeTargetProduct"
          style="margin-bottom: 12px; padding: 12px; border-radius: 8px; background: #1a150f; border: 1px solid var(--brass)"
          @submit.prevent="confirmExchangeProduct"
        >
          <div style="font-size: 12px; color: var(--brass-light); margin-bottom: 6px">
            核验兑领「{{ exchangeTargetProduct.name }}」（消耗 {{ exchangeTargetProduct.points_price }} 积分）
          </div>
          <input
            v-model="exchangePayPwd"
            type="password"
            maxlength="6"
            autocomplete="off"
            class="field-input"
            placeholder="请输入6位支付密码确认兑领"
            style="margin-bottom: 8px"
          />
          <div style="display: flex; gap: 8px">
            <button type="submit" class="btn-brass" style="flex: 1; padding: 7px">确认扣分兑领</button>
            <button type="button" class="btn-ghost" style="padding: 7px 12px" @click="exchangeTargetProduct = null">取消</button>
          </div>
        </form>

        <div class="products-grid">
          <div
            v-for="p in redeemableProducts"
            :key="p.id"
            style="
              background: #12100d;
              border: 1px solid rgba(197, 160, 89, 0.16);
              border-radius: 8px;
              padding: 12px;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
            "
          >
            <div>
              <span class="brass-badge" style="font-size: 9px">{{ p.category }}</span>
              <div style="font-family: var(--font-serif); font-size: 13px; font-weight: 600; color: var(--ink-light); margin-top: 6px">
                {{ p.name }}
              </div>
              <div style="font-size: 11px; color: var(--ink-secondary); margin-top: 3px">{{ p.vintage_or_origin }}</div>
            </div>

            <div style="margin-top: 12px; padding-top: 8px; border-top: 1px solid rgba(197, 160, 89, 0.1); display: flex; justify-content: space-between; align-items: center">
              <span style="font-family: var(--font-num); font-size: 14px; font-weight: 600; color: var(--brass-light)">
                {{ p.points_price }} <small style="font-size: 10px">分</small>
              </span>
              <button class="btn-brass" style="padding: 5px 10px; font-size: 11px" @click="startExchangeProduct(p)">
                兑领
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 积分流水账本 -->
      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">积分流转明细</span>
          <span class="section-sub-en">POINTS LEDGER</span>
        </div>
        <div v-if="!referralData.pointsLogs?.length" style="font-size: 12px; color: var(--ink-muted)">暂无积分明细</div>
        <div
          v-for="log in referralData.pointsLogs?.slice(0, 10)"
          :key="log.id"
          style="display: flex; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid rgba(197, 160, 89, 0.08); font-size: 12px"
        >
          <div>
            <div style="color: var(--ink-light)">{{ log.remark }}</div>
            <div style="font-size: 11px; color: var(--ink-muted); margin-top: 2px">{{ log.created_at }}</div>
          </div>
          <div
            style="font-family: var(--font-num); font-size: 15px; font-weight: 600"
            :style="{ color: log.points_change >= 0 ? 'var(--brass-light)' : '#d96b5c' }"
          >
            {{ log.points_change >= 0 ? `+${log.points_change}` : log.points_change }}
          </div>
        </div>
      </div>
    </div>

    <!-- 3. 好友资产礼赠过户（余额 / 存酒存茶 / 寄养雪茄） -->
    <div v-if="panel === 'transfer'" class="lacquer-card">
      <div class="section-header">
        <span class="section-title-cn">好友资产礼赠与过户</span>
        <span class="section-sub-en">ASSET GIFTING</span>
      </div>

      <form @submit.prevent="submitTransfer">
        <div class="segmented-bar" style="grid-template-columns: repeat(3, 1fr); margin-bottom: 14px">
          <div class="segment-item" :class="{ active: assetType === 'BALANCE' }" @click="assetType = 'BALANCE'">
            储值本金
          </div>
          <div class="segment-item" :class="{ active: assetType === 'WINE_TEA' }" @click="assetType = 'WINE_TEA'">
            名茶佳酿
          </div>
          <div class="segment-item" :class="{ active: assetType === 'CIGAR' }" @click="assetType = 'CIGAR'">
            醇化雪茄
          </div>
        </div>

        <div v-if="assetType === 'BALANCE'" style="margin-bottom: 12px">
          <span class="field-label">转赠储值本金 (当前可转 ¥{{ Number(member.balancePrincipal || 0).toLocaleString() }})</span>
          <input v-model.number="transferAmt" type="number" class="field-input" placeholder="输入转赠金额" />
        </div>

        <div v-if="assetType === 'WINE_TEA'" style="margin-bottom: 12px">
          <span class="field-label">选择名下在窖酒茶</span>
          <select v-model="selectedAssetId" class="field-input" style="margin-bottom: 8px">
            <option :value="undefined" disabled>请选择要过户的酒茶</option>
            <option
              v-for="c in overview.custodies?.filter((x: any) => x.status === 'STORED')"
              :key="c.id"
              :value="c.id"
            >
              {{ c.item_name }} (存余 {{ c.remaining_qty }}{{ c.unit }})
            </option>
          </select>
          <input v-model.number="transferAmt" type="number" class="field-input" placeholder="输入转赠数量" />
        </div>

        <div v-if="assetType === 'CIGAR'" style="margin-bottom: 12px">
          <span class="field-label">选择名下在柜雪茄（将完整延续已醇化天数）</span>
          <select v-model="selectedAssetId" class="field-input" style="margin-bottom: 8px">
            <option :value="undefined" disabled>请选择要过户的雪茄</option>
            <option
              v-for="cg in overview.cigars?.filter((x: any) => x.remaining_count > 0)"
              :key="cg.id"
              :value="cg.id"
            >
              {{ cg.cigar_name }} (余 {{ cg.remaining_count }}支 · 已醇化{{ cg.agedDays }}日)
            </option>
          </select>
          <input v-model.number="transferAmt" type="number" class="field-input" placeholder="输入转赠支数" />
        </div>

        <div style="margin-bottom: 12px">
          <span class="field-label">受赠挚友会籍卡号或手机号码</span>
          <input
            v-model="receiverIdentifier"
            class="field-input"
            placeholder="如 VIP-0002"
          />
        </div>

        <div style="margin-bottom: 12px">
          <span class="field-label">雅致赠言</span>
          <input v-model="greetingMessage" class="field-input" placeholder="如：佳酿赠知己，谨祝商祺" />
        </div>

        <div style="margin-bottom: 16px">
          <span class="field-label">本人6位支付密码验证</span>
          <input
            v-model="payPassword"
            type="password"
            maxlength="6"
            autocomplete="off"
            class="field-input"
            placeholder="请输入6位数字支付密码"
          />
        </div>

        <button type="submit" class="btn-brass" style="width: 100%; padding: 12px">
          验证密码并执行资产过户
        </button>
      </form>

      <!-- 礼赠往来记录 -->
      <div v-if="overview.transfers?.length" style="margin-top: 18px; padding-top: 14px; border-top: 1px solid rgba(197, 160, 89, 0.12)">
        <div class="field-label" style="margin-bottom: 8px">近期礼赠过户记录</div>
        <div
          v-for="t in overview.transfers.slice(0, 6)"
          :key="t.id"
          style="padding: 8px 0; border-bottom: 1px solid rgba(197, 160, 89, 0.08); font-size: 12px"
        >
          <div style="display: flex; justify-content: space-between; color: var(--ink-light)">
            <span>{{ t.sender_id === member.id ? `赠予 ${t.receiver_name}` : `获赠自 ${t.sender_name}` }}</span>
            <span style="color: var(--brass-light)">{{ t.asset_summary }}</span>
          </div>
          <div style="font-size: 11px; color: var(--ink-muted); margin-top: 2px">
            “{{ t.greeting_message }}” · {{ t.created_at?.slice(0, 16) }}
          </div>
        </div>
      </div>
    </div>

    <!-- 4. 个人资料管理与私宴偏好设定 -->
    <div v-if="panel === 'profile'">
      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">个人资料管理</span>
          <span class="section-sub-en">PERSONAL PROFILE</span>
        </div>

        <div style="display: grid; grid-template-columns: 1.4fr 1fr; gap: 10px; margin-bottom: 12px">
          <div>
            <span class="field-label">贵宾姓名 / 雅号</span>
            <input v-model="profileForm.name" class="field-input" placeholder="您的尊称" />
          </div>
          <div>
            <span class="field-label">席间敬称</span>
            <select v-model="profileForm.honorific" class="field-input">
              <option value="阁下">阁下</option>
              <option value="先生">先生</option>
              <option value="女士">女士</option>
              <option value="董事长">董事长</option>
            </select>
          </div>
        </div>

        <div class="form-two-col" style="margin-bottom: 12px">
          <div>
            <span class="field-label">生辰纪念日（生辰当月享专属私宴礼）</span>
            <input v-model="profileForm.birthday" type="date" class="field-input" />
          </div>
          <div>
            <span class="field-label">常驻城市 / 府邸</span>
            <input v-model="profileForm.city" class="field-input" placeholder="如：上海 · 外滩" />
          </div>
        </div>

        <div style="margin-bottom: 14px">
          <span class="field-label">席间侍茶偏好</span>
          <input
            v-model="profileForm.teaPreference"
            class="field-input"
            placeholder="如：老班章古树普洱 / 武夷山牛栏坑肉桂"
          />
        </div>

        <div style="padding-top: 12px; border-top: 1px solid rgba(197, 160, 89, 0.14); margin-bottom: 12px">
          <span class="field-label">常客私宴饮食禁忌档案（预订私宴时自动同步主厨）</span>
          <div style="margin: 8px 0 10px">
            <span
              v-for="tag in dietaryOptions"
              :key="tag"
              class="tag-pill"
              :class="{ 'active-vermilion': prefTags.includes(tag) }"
              @click="togglePrefTag(tag)"
            >
              {{ tag }}
            </span>
          </div>
          <textarea
            v-model="prefNotes"
            rows="2"
            class="field-input"
            placeholder="其他饮食忌口、菜品咸淡或侍酒醒酒温度偏好..."
          />
        </div>

        <button class="btn-brass" style="width: 100%; padding: 12px" @click="savePersonalProfile">
          保存个人资料与侍餐偏好
        </button>
      </div>
    </div>

    <!-- 5. 密码与安全常规设定（含微信绑定与自动登录） -->
    <div v-if="panel === 'security'">
      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">微信账号绑定 · 自动登录</span>
          <span class="section-sub-en">WECHAT AUTO-LOGIN</span>
        </div>

        <div
          style="
            background: #12100d;
            border: 1px solid rgba(197, 160, 89, 0.16);
            border-radius: 6px;
            padding: 12px 14px;
            margin-bottom: 12px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
          "
        >
          <div>
            <div style="font-size: 13px; color: var(--ink-light); font-weight: 500">
              当前状态：
              <span :style="{ color: member.wxBound ? '#75cf95' : 'var(--brass-light)' }">
                {{ member.wxBound ? '已绑定微信，打开即自动登录' : '尚未绑定微信号' }}
              </span>
            </div>
            <div v-if="member.wxOpenidMasked" style="font-size: 11px; color: var(--ink-muted); margin-top: 4px; font-family: var(--font-num)">
              微信标识：{{ member.wxOpenidMasked }}
            </div>
            <div v-else style="font-size: 11px; color: var(--ink-muted); margin-top: 4px">
              绑定后每次通过微信或当前设备进入会所，将免密自动登录您的会籍。
            </div>
          </div>

          <button
            v-if="!member.wxBound"
            type="button"
            class="btn-brass"
            style="padding: 9px 14px; font-size: 12px"
            :disabled="wxActionBusy"
            @click="handleBindWechat"
          >
            {{ wxActionBusy ? '正在绑定...' : '立即绑定微信' }}
          </button>
          <button
            v-else
            type="button"
            class="btn-ghost"
            style="padding: 9px 14px; font-size: 12px"
            :disabled="wxActionBusy"
            @click="handleUnbindWechat"
          >
            {{ wxActionBusy ? '处理中...' : '解除绑定' }}
          </button>
        </div>
      </div>

      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">消费核验与安全偏好</span>
          <span class="section-sub-en">VERIFICATION PREFERENCE</span>
        </div>

        <div style="margin-bottom: 14px">
          <span class="field-label">到店消费二次验证方式</span>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 6px">
            <div
              @click="profileForm.verifyPreference = 'MOBILE_POPUP'"
              style="padding: 11px 12px; border-radius: 6px; cursor: pointer; border: 1px solid; font-size: 12px; text-align: center"
              :style="{
                borderColor: profileForm.verifyPreference === 'MOBILE_POPUP' ? 'var(--brass)' : 'rgba(197,160,89,0.16)',
                color: profileForm.verifyPreference === 'MOBILE_POPUP' ? 'var(--brass-light)' : 'var(--ink-secondary)',
              }"
            >
              手机弹窗输入密码（推荐）
            </div>
            <div
              @click="profileForm.verifyPreference = 'POS_KEYPAD'"
              style="padding: 11px 12px; border-radius: 6px; cursor: pointer; border: 1px solid; font-size: 12px; text-align: center"
              :style="{
                borderColor: profileForm.verifyPreference === 'POS_KEYPAD' ? 'var(--brass)' : 'rgba(197,160,89,0.16)',
                color: profileForm.verifyPreference === 'POS_KEYPAD' ? 'var(--brass-light)' : 'var(--ink-secondary)',
              }"
            >
              案头密码键盘现场输入
            </div>
          </div>
        </div>

        <div style="font-size: 11px; color: var(--ink-secondary); line-height: 1.65; margin-bottom: 12px">
          为保障阁下账户资金与私藏酒茄安全，每次出示动态会员码结算或发起资产转赠时，均须通过您本人的 6 位支付密码核验。
        </div>

        <button class="btn-ghost" style="width: 100%" @click="savePersonalProfile">
          保存核验偏好设定
        </button>
      </div>

      <div class="lacquer-card">
        <div class="section-header">
          <span class="section-title-cn">修改 / 找回 6位消费支付密码</span>
          <span class="section-sub-en">PAYMENT PASSWORD</span>
        </div>

        <div class="segmented-bar" style="grid-template-columns: 1fr 1fr; margin-bottom: 14px">
          <div class="segment-item" :class="{ active: pwdMode === 'OLD_PWD' }" @click="pwdMode = 'OLD_PWD'">
            按原密码修改
          </div>
          <div class="segment-item" :class="{ active: pwdMode === 'SMS_RESET' }" @click="pwdMode = 'SMS_RESET'">
            忘记原密码 · 短信重设
          </div>
        </div>

        <form v-if="pwdMode === 'OLD_PWD'" @submit.prevent="changePayPwd">
          <div style="margin-bottom: 10px">
            <span class="field-label">当前 6 位支付密码</span>
            <input
              v-model="pwdForm.oldPassword"
              type="password"
              maxlength="6"
              autocomplete="current-password"
              class="field-input"
              placeholder="请输入当前6位数字支付密码"
            />
          </div>

          <div class="form-two-col" style="margin-bottom: 14px">
            <div>
              <span class="field-label">新 6 位支付密码</span>
              <input
                v-model="pwdForm.newPassword"
                type="password"
                maxlength="6"
                autocomplete="new-password"
                class="field-input"
                placeholder="设置新6位数字密码"
              />
            </div>
            <div>
              <span class="field-label">确认新支付密码</span>
              <input
                v-model="pwdForm.confirmPassword"
                type="password"
                maxlength="6"
                autocomplete="new-password"
                class="field-input"
                placeholder="再次输入新密码"
              />
            </div>
          </div>

          <button type="submit" class="btn-brass" style="width: 100%; padding: 12px">
            确认更新支付密码
          </button>
        </form>

        <form v-else @submit.prevent="resetPayPwdBySms">
          <div style="font-size: 12px; color: var(--ink-secondary); margin-bottom: 10px">
            将向您的预留手机 <strong style="color: var(--brass-light)">{{ member.maskedPhone }}</strong> 发送一次性安全验证码，核验后可直接重设 6 位密码并解除错误锁定。
          </div>

          <div style="margin-bottom: 10px">
            <span class="field-label">6位短信验证码</span>
            <div style="display: flex; gap: 8px">
              <input
                v-model="smsResetForm.code"
                maxlength="6"
                class="field-input"
                style="flex: 1; letter-spacing: 4px; font-family: var(--font-num)"
                placeholder="输入6位短信验证码"
              />
              <button
                type="button"
                class="btn-ghost"
                style="white-space: nowrap; padding: 0 12px; font-size: 12px"
                :disabled="smsResetCooldown > 0"
                @click="sendResetSmsForProfile"
              >
                {{ smsResetCooldown > 0 ? `${smsResetCooldown}s 后重发` : '获取验证码' }}
              </button>
            </div>
          </div>

          <div class="form-two-col" style="margin-bottom: 14px">
            <div>
              <span class="field-label">新 6 位支付密码</span>
              <input
                v-model="smsResetForm.newPassword"
                type="password"
                maxlength="6"
                autocomplete="new-password"
                class="field-input"
                placeholder="设置新6位数字密码"
              />
            </div>
            <div>
              <span class="field-label">确认新支付密码</span>
              <input
                v-model="smsResetForm.confirmPassword"
                type="password"
                maxlength="6"
                autocomplete="new-password"
                class="field-input"
                placeholder="再次输入新密码"
              />
            </div>
          </div>

          <button type="submit" class="btn-brass" style="width: 100%; padding: 12px">
            验证短信并重设 6 位密码
          </button>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { clientApi, getOrCreateSimWxOpenId } from '../api';

const props = defineProps<{
  member: any;
  overview: any;
  campaigns?: any[];
  clubSettings?: any;
  initialSubPanel?: 'recharge' | 'referral' | 'transfer' | 'profile' | 'security';
}>();
const emit = defineEmits(['refresh', 'toast', 'open-qr']);

function notify(msg: string) {
  alert(msg);
  emit('toast', msg);
}

const panel = ref<'recharge' | 'referral' | 'transfer' | 'profile' | 'security'>(
  props.initialSubPanel || 'recharge'
);

watch(
  () => props.initialSubPanel,
  (val) => {
    if (val) panel.value = val;
  }
);

// 1. 在线储值（实时联动后台「活动管理」配置的赠送现金、积分与礼品）
const activeCampaigns = ref<any[]>(props.campaigns || []);
const selectedCampaignId = ref<number | undefined>(undefined);

const rechargeTiers = computed(() => {
  const promos = activeCampaigns.value.filter((c) => c.campaign_type === 'RECHARGE_PROMO');
  return promos.map((c) => ({
    campaignId: c.id,
    principal: Number(c.threshold_amount),
    bonus: Number(c.bonus_cash || 0),
    points: Number(c.bonus_points || 0),
    giftText: c.gift_name && c.gift_qty > 0 ? `赠「${c.gift_name} × ${c.gift_qty}」` : '',
    desc:
      c.gift_name && c.gift_qty > 0
        ? `赠 ${c.bonus_points || 0} 积分 · ${c.gift_name}×${c.gift_qty}`
        : c.description || `赠 ${c.bonus_points || 0} 礼遇积分`,
    badge: c.badge_text || '',
  }));
});

const selectedPrincipal = ref(10000);
const selectedBonus = ref(0);
const useCustomAmount = ref(false);
const customAmount = ref<number | undefined>(undefined);
const payChannel = ref<'WECHAT' | 'ALIPAY'>('WECHAT');

const effectivePrincipal = computed(() => {
  if (useCustomAmount.value && customAmount.value && customAmount.value > 0) {
    return customAmount.value;
  }
  return selectedPrincipal.value;
});

const effectiveBonus = computed(() => {
  if (useCustomAmount.value && customAmount.value && customAmount.value > 0) {
    const p = customAmount.value;
    const matched = [...rechargeTiers.value]
      .sort((a, b) => b.principal - a.principal)
      .find((t) => p >= t.principal);
    return matched ? matched.bonus : 0;
  }
  return selectedBonus.value;
});

function selectTier(tier: { campaignId?: number; principal: number; bonus: number }) {
  useCustomAmount.value = false;
  selectedCampaignId.value = tier.campaignId;
  selectedPrincipal.value = tier.principal;
  selectedBonus.value = tier.bonus;
}

async function submitRecharge() {
  try {
    const res = await clientApi.submitRechargeRequest(props.member.id, {
      principalAmount: effectivePrincipal.value,
      campaignId: useCustomAmount.value ? undefined : selectedCampaignId.value,
      paymentChannel: payChannel.value,
    });
    notify(res.message || `已提交储值申请单 ${res.request_no}，待会所收银核实收款后入账`);
    emit('refresh');
  } catch (e: any) {
    notify(e.message);
  }
}

// 2. 挚友引荐（链接绑定 & 积分兑礼）
const referralData = ref<any>({});
const allProducts = ref<any[]>([]);
const gatewayStatus = ref<any>({});
const pointsRule = ref<any>({ points_to_rmb_rate: 1, max_deduct_percent: 10, is_active: 1 });
const exchangeTargetProduct = ref<any>(null);
const exchangePayPwd = ref('');
const redeemableProducts = computed(() =>
  allProducts.value.filter((p) => Number(p.points_price) > 0 && p.status !== 'INACTIVE')
);

const inviteUrl = computed(() => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?invite=${encodeURIComponent(props.member?.memberNo || '')}`;
});

async function loadReferralData() {
  if (!props.member?.id) return;
  const [refRes, prodRes, campRes, ruleRes, gwRes] = await Promise.all([
    clientApi.getDirectReferrals(props.member.id),
    clientApi.getProducts(),
    clientApi.getCampaigns(),
    clientApi.getPointsRule().catch(() => ({ points_to_rmb_rate: 1, max_deduct_percent: 10, is_active: 1 })),
    clientApi.getGatewayPublicStatus().catch(() => ({})),
  ]);
  referralData.value = refRes;
  allProducts.value = prodRes;
  activeCampaigns.value = campRes || [];
  pointsRule.value = ruleRes || pointsRule.value;
  gatewayStatus.value = gwRes || {};
  if (rechargeTiers.value.length > 0 && !selectedCampaignId.value) {
    selectTier(rechargeTiers.value[0]);
  }
}

function copyInviteLink() {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(inviteUrl.value);
  }
  notify('专属引荐注册链接已复制，挚友通过链接注册即自动绑定关系');
}

function startExchangeProduct(p: any) {
  exchangeTargetProduct.value = p;
  exchangePayPwd.value = '';
}

async function confirmExchangeProduct() {
  if (!exchangeTargetProduct.value) return;
  if (!/^\d{6}$/.test(exchangePayPwd.value)) {
    return notify('请输入6位数字支付密码（若未设置请先在下方设置支付密码）');
  }
  const p = exchangeTargetProduct.value;
  try {
    await clientApi.exchangePointsProduct({
      memberId: props.member.id,
      orderType: 'POINTS_EXCHANGE',
      payChannel: 'POINTS',
      payPassword: exchangePayPwd.value,
      items: [
        {
          productId: p.id,
          quantity: 1,
          consumeMode: p.support_custody ? 'INTO_CUSTODY' : 'TAKEAWAY',
        },
      ],
    });
    notify(`已为您兑领「${p.name}」`);
    exchangeTargetProduct.value = null;
    exchangePayPwd.value = '';
    await loadReferralData();
    emit('refresh');
  } catch (e: any) {
    notify(e.message);
  }
}

// 3. 资产礼赠过户
const assetType = ref<'BALANCE' | 'WINE_TEA' | 'CIGAR'>('BALANCE');
const selectedAssetId = ref<number | undefined>(undefined);
const transferAmt = ref<number>(1000);
const receiverIdentifier = ref('');
const greetingMessage = ref('');
const payPassword = ref('');

async function submitTransfer() {
  if (!receiverIdentifier.value.trim()) {
    return notify('请输入受赠挚友的11位手机号或会籍编号');
  }
  try {
    const res = await clientApi.transferAsset(props.member.id, {
      receiverIdentifier: receiverIdentifier.value.trim(),
      assetType: assetType.value,
      sourceAssetId: selectedAssetId.value,
      amountOrQty: transferAmt.value,
      greetingMessage: greetingMessage.value.trim() || '名酿佳茗，敬呈知音品鉴',
      payPassword: payPassword.value,
    });
    notify(`礼赠过户完成：已将 ${res.assetSummary} 转入 ${res.receiverName} 名下`);
    payPassword.value = '';
    receiverIdentifier.value = '';
    greetingMessage.value = '';
    emit('refresh');
  } catch (e: any) {
    notify(e.message);
  }
}

// 4. 个人资料管理 & 5. 密码与安全
const dietaryOptions = [
  '海鲜过敏',
  '坚果过敏',
  '不吃牛肉',
  '不吃羊肉',
  '不吃香菜',
  '免葱姜蒜',
  '免辣',
  '少盐少油',
  '痛风低嘌呤',
  '清真饮食',
  '全素食',
];
const prefTags = ref<string[]>([]);
const prefNotes = ref('');
const profileForm = ref({
  name: '',
  honorific: '阁下',
  birthday: '',
  city: '',
  teaPreference: '',
  verifyPreference: 'MOBILE_POPUP',
});
const pwdForm = ref({ oldPassword: '', newPassword: '', confirmPassword: '' });

watch(
  () => props.member,
  (m) => {
    if (m) {
      profileForm.value.name = m.name || '';
      const dp = m.dietaryPreferences || {};
      prefTags.value = Array.isArray(dp.tags) ? [...dp.tags] : [];
      prefNotes.value = dp.notes || '';
      profileForm.value.honorific = dp.honorific || '阁下';
      profileForm.value.birthday = dp.birthday || '';
      profileForm.value.city = dp.city || '';
      profileForm.value.teaPreference = dp.teaPreference || '';
      profileForm.value.verifyPreference = dp.verifyPreference || 'MOBILE_POPUP';
      loadReferralData();
    }
  },
  { immediate: true }
);

function togglePrefTag(tag: string) {
  const idx = prefTags.value.indexOf(tag);
  if (idx >= 0) prefTags.value.splice(idx, 1);
  else prefTags.value.push(tag);
}

async function savePersonalProfile() {
  try {
    await clientApi.updatePreferences(props.member.id, {
      name: profileForm.value.name,
      honorific: profileForm.value.honorific,
      birthday: profileForm.value.birthday,
      city: profileForm.value.city,
      teaPreference: profileForm.value.teaPreference,
      verifyPreference: profileForm.value.verifyPreference,
      dietaryTags: prefTags.value,
      dietaryNotes: prefNotes.value,
    });
    notify('个人资料与偏好设定已保存');
    emit('refresh');
  } catch (e: any) {
    notify(e.message);
  }
}

async function changePayPwd() {
  if (!/^\d{6}$/.test(pwdForm.value.newPassword)) {
    notify('新支付密码须为6位数字');
    return;
  }
  if (pwdForm.value.newPassword !== pwdForm.value.confirmPassword) {
    notify('两次输入的新支付密码不一致');
    return;
  }
  try {
    await clientApi.updatePayPassword(props.member.id, {
      oldPassword: pwdForm.value.oldPassword,
      newPassword: pwdForm.value.newPassword,
    });
    notify('6位消费支付密码已更新');
    pwdForm.value = { oldPassword: '', newPassword: '', confirmPassword: '' };
  } catch (e: any) {
    notify(e.message);
  }
}

const pwdMode = ref<'OLD_PWD' | 'SMS_RESET'>('OLD_PWD');
const smsResetCooldown = ref(0);
let smsResetTimer: any = null;
const smsResetForm = ref({ code: '', newPassword: '', confirmPassword: '' });

async function sendResetSmsForProfile() {
  if (!props.member?.id) return;
  try {
    const res = await clientApi.sendSmsCode({
      memberId: props.member.id,
      purpose: 'SMS_RESET_PWD',
    });
    smsResetCooldown.value = 60;
    if (smsResetTimer) clearInterval(smsResetTimer);
    smsResetTimer = setInterval(() => {
      smsResetCooldown.value -= 1;
      if (smsResetCooldown.value <= 0) clearInterval(smsResetTimer);
    }, 1000);
    if (res.simulatedCode) {
      smsResetForm.value.code = res.simulatedCode;
      notify(`模拟模式验证码已下发（已自动填入）：${res.simulatedCode}`);
    } else {
      notify(res.message || '短信验证码已发送至预留手机');
    }
  } catch (e: any) {
    notify(e.message);
  }
}

async function resetPayPwdBySms() {
  if (!props.member?.id) return;
  if (!/^\d{6}$/.test(smsResetForm.value.code.trim())) {
    notify('请输入6位短信验证码');
    return;
  }
  if (!/^\d{6}$/.test(smsResetForm.value.newPassword)) {
    notify('新支付密码须为6位纯数字');
    return;
  }
  if (smsResetForm.value.newPassword !== smsResetForm.value.confirmPassword) {
    notify('两次输入的新支付密码不一致');
    return;
  }
  try {
    await clientApi.resetPayPasswordBySms(props.member.id, {
      code: smsResetForm.value.code.trim(),
      newPassword: smsResetForm.value.newPassword,
    });
    notify('6位消费支付密码已通过短信核验重设');
    smsResetForm.value = { code: '', newPassword: '', confirmPassword: '' };
    pwdMode.value = 'OLD_PWD';
    emit('refresh');
  } catch (e: any) {
    notify(e.message);
  }
}

const wxActionBusy = ref(false);

async function handleBindWechat() {
  if (!props.member?.id) return;
  wxActionBusy.value = true;
  try {
    const cleanUrl = window.location.origin + window.location.pathname;
    const status = await clientApi.getWechatAuthUrl(cleanUrl, 'LANTING_WX_BIND');
    if (status?.ready && status.authUrl) {
      window.location.href = status.authUrl;
      return;
    }
    const res = await clientApi.bindWechat(props.member.id, {
      wxOpenId: getOrCreateSimWxOpenId(),
    });
    if (res?.member) {
      notify('微信账号绑定成功！后续进入会所将自动登录');
      emit('refresh');
    }
  } catch (e: any) {
    notify(e.message);
  } finally {
    wxActionBusy.value = false;
  }
}

async function handleUnbindWechat() {
  if (!props.member?.id) return;
  wxActionBusy.value = true;
  try {
    await clientApi.unbindWechat(props.member.id);
    notify('已解除微信绑定');
    emit('refresh');
  } catch (e: any) {
    notify(e.message);
  } finally {
    wxActionBusy.value = false;
  }
}

onMounted(loadReferralData);
</script>
