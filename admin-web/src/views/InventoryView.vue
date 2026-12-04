<template>
  <div>
    <!-- 顶部库存四维指标牌 -->
    <el-row :gutter="18" style="margin-bottom: 18px">
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card dark-gold">
          <div class="stat-label">INVENTORY VALUATION · 实物库藏成本总估值</div>
          <div class="stat-value">¥ {{ Number(overview.summary?.totalValuation || 0).toLocaleString() }}</div>
          <div style="margin-top: 6px; font-size: 12px; color: #b7a990">
            涵盖古树茶、佳酿、古巴雪茄与定制礼盒
          </div>
        </div>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card">
          <div class="stat-label">TOTAL PHYSICAL SKUS · 在册实物商品</div>
          <div class="stat-value">{{ overview.summary?.totalSku || 0 }} <span style="font-size: 15px">项</span></div>
          <div style="margin-top: 6px; font-size: 12px; color: var(--ink-secondary)">
            支持分品类独立建档与批次出入库
          </div>
        </div>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card">
          <div class="stat-label">LOW STOCK ALERTS · 低于安全库存预警</div>
          <div
            class="stat-value"
            :style="{ color: (overview.summary?.lowStockCount || 0) > 0 ? '#9e2a2b' : '#4f7842' }"
          >
            {{ overview.summary?.lowStockCount || 0 }} <span style="font-size: 15px">项</span>
          </div>
          <div style="margin-top: 6px; font-size: 12px; color: var(--ink-secondary)">
            低于安全库存线需采购主管及时补货
          </div>
        </div>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <div class="stat-card">
          <div class="stat-label">STOCKTAKING ARCHIVES · 累计实物盘点单</div>
          <div class="stat-value">{{ overview.summary?.totalStocktakes || 0 }} <span style="font-size: 15px">单</span></div>
          <div style="margin-top: 6px; font-size: 12px; color: var(--ink-secondary)">
            账实核对自动计算盈亏并平账
          </div>
        </div>
      </el-col>
    </el-row>

    <el-tabs v-model="activeTab" type="border-card">
      <!-- Tab 1: 商品库存台账与出入库登记 -->
      <el-tab-pane label="库藏实物台账与采购出入库" name="stock">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px">
          <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap">
            <el-radio-group v-model="catFilter" size="small">
              <el-radio-button value="ALL">全部实物</el-radio-button>
              <el-radio-button v-for="cat in physicalCategories" :key="cat.code" :value="cat.code">
                {{ cat.short_name || cat.name }}
              </el-radio-button>
              <el-radio-button value="SERVICES">会所服务</el-radio-button>
            </el-radio-group>
            <el-checkbox v-model="onlyLowStock">仅看低库存预警</el-checkbox>
            <el-checkbox v-model="showInactive">显示已下架</el-checkbox>
          </div>
          <div style="display: flex; gap: 8px">
            <el-button size="small" @click="activeTab = 'categories'">管理品类</el-button>
            <el-button type="warning" plain size="small" @click="openNewStocktakeModal">发起实物盘点平账</el-button>
            <el-button type="primary" size="small" @click="openCreateSkuModal">新增商品 SKU</el-button>
          </div>
        </div>

        <el-table :data="filteredProducts" size="small" stripe>
          <el-table-column prop="sku_code" label="SKU 编码" width="110" />
          <el-table-column label="品类" width="95">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">{{ categoryNameMap[row.category] || row.category }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="藏品/商品名称" min-width="180">
            <template #default="{ row }">
              <span :style="{ color: row.status === 'INACTIVE' ? '#999' : 'inherit' }">{{ row.name }}</span>
              <el-tag v-if="row.status === 'INACTIVE'" size="small" type="info" style="margin-left: 6px">已下架</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="vintage_or_origin" label="年份 / 规格" min-width="140" />
          <el-table-column label="零售价 / 成本 / 积分兑" width="180">
            <template #default="{ row }">
              <span style="font-family: var(--font-num); font-weight: 700">¥{{ row.price }}</span>
              <span style="font-size: 11px; color: var(--ink-secondary); margin-left: 4px">
                (本 ¥{{ row.cost_price || Math.round(row.price * 0.55) }})
              </span>
              <div v-if="row.points_price > 0" style="font-size: 11px; color: #8c6928">
                可积分兑换：{{ row.points_price }} 分
              </div>
            </template>
          </el-table-column>
          <el-table-column label="当前账面库存" width="125">
            <template #default="{ row }">
              <span
                style="font-family: var(--font-num); font-size: 15px; font-weight: 700"
                :style="{ color: row.isLowStock ? 'var(--vermilion)' : 'var(--ink-primary)' }"
              >
                {{ row.stock_qty }}
              </span>
              <span style="font-size: 12px; color: var(--ink-secondary); margin-left: 4px">{{ row.unit }}</span>
              <span v-if="row.isLowStock" class="seal-pill" style="margin-left: 6px; font-size: 9px; padding: 1px 4px">缺货预警</span>
            </template>
          </el-table-column>
          <el-table-column label="安全预警线" width="90">
            <template #default="{ row }">{{ row.min_safety_stock || 10 }} {{ row.unit }}</template>
          </el-table-column>
          <el-table-column label="库存成本货值" width="110">
            <template #default="{ row }">
              <span style="font-family: var(--font-num)">¥{{ Number(row.stockValue || 0).toLocaleString() }}</span>
            </template>
          </el-table-column>
          <el-table-column label="出入库与商品管理" width="235" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" link size="small" @click="openAdjustModal(row, 'PURCHASE_IN')">
                入库
              </el-button>
              <el-button type="danger" link size="small" @click="openAdjustModal(row, 'LOSS_OUT')">
                出库
              </el-button>
              <el-button type="warning" link size="small" @click="openEditSkuModal(row)">
                编辑
              </el-button>
              <el-button
                :type="row.status === 'ACTIVE' ? 'info' : 'success'"
                link
                size="small"
                @click="toggleProductStatus(row)"
              >
                {{ row.status === 'ACTIVE' ? '下架' : '上架' }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 2: 实物盘点单与账实平账 -->
      <el-tab-pane label="库存实物盘点单 (Stocktaking)" name="stocktake">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px">
          <span style="font-size: 12px; color: var(--ink-secondary)">
            定期核对库房实盘数量与系统账面数量，一键自动生成盘盈/盘亏差异金额并修正系统库存
          </span>
          <el-button type="primary" size="small" @click="openNewStocktakeModal">新建实物盘点单</el-button>
        </div>

        <el-table :data="overview.stocktakes" size="small" stripe empty-text="尚无历史盘点单，请点击右上角「新建实物盘点单」">
          <el-table-column prop="stocktake_no" label="盘点单号" width="155" />
          <el-table-column prop="scope_category" label="盘点范围" width="100" />
          <el-table-column prop="total_sku_count" label="盘点品项数" width="100" />
          <el-table-column label="盘盈/盘亏异常项" width="130">
            <template #default="{ row }">
              <el-tag size="small" :type="row.abnormal_sku_count > 0 ? 'warning' : 'success'">
                {{ row.abnormal_sku_count > 0 ? `${row.abnormal_sku_count} 项差异` : '全数账实相符' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="盈亏合计货值" width="140">
            <template #default="{ row }">
              <span
                style="font-family: var(--font-num); font-weight: 700"
                :style="{ color: row.diff_amount_total < 0 ? 'var(--vermilion)' : row.diff_amount_total > 0 ? '#4f7842' : '#666' }"
              >
                {{ row.diff_amount_total > 0 ? '+' : '' }}¥{{ Number(row.diff_amount_total).toLocaleString() }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="operator_name" label="盘点主管" width="110" />
          <el-table-column prop="remark" label="盘点备注" min-width="160" />
          <el-table-column prop="created_at" label="盘点时间" width="155" />
          <el-table-column label="明细" width="90" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" link size="small" @click="viewStocktakeDetail(row)">查看明细</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Tab 3: 出入库与平账流水 -->
      <el-tab-pane label="出入库与平账审计流水" name="logs">
        <el-table :data="overview.logs" size="small" stripe>
          <el-table-column prop="log_no" label="流水单号" width="150" />
          <el-table-column prop="product_name" label="商品名称" min-width="180" />
          <el-table-column label="变动类型" width="120">
            <template #default="{ row }">
              <el-tag size="small" :type="row.change_qty > 0 ? 'success' : 'warning'">
                {{ logTypeLabels[row.change_type] || row.change_type }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="变动数量" width="100">
            <template #default="{ row }">
              <strong :style="{ color: row.change_qty > 0 ? '#4f7842' : 'var(--vermilion)' }">
                {{ row.change_qty > 0 ? `+${row.change_qty}` : row.change_qty }}
              </strong>
            </template>
          </el-table-column>
          <el-table-column label="变动前 -> 变动后" width="130">
            <template #default="{ row }">{{ row.stock_before }} → <strong>{{ row.stock_after }}</strong></template>
          </el-table-column>
          <el-table-column prop="remark" label="批次/原因说明" min-width="200" />
          <el-table-column prop="operator_name" label="经办人" width="100" />
          <el-table-column prop="created_at" label="时间" width="155" />
        </el-table>
      </el-tab-pane>

      <!-- Tab 4: 商品与服务品类管理 -->
      <el-tab-pane label="商品品类管理 (Categories)" name="categories">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px">
          <span style="font-size: 12px; color: var(--ink-secondary)">
            可自定义扩充茶器、参茸滋补、洋酒或包房服务品类；启用后将自动同步至「库存建档」「案头/手机收银台」及「会员端首页馆藏」。
          </span>
          <el-button type="primary" size="small" @click="openCreateCategoryModal">新增商品品类</el-button>
        </div>

        <el-table :data="categories" size="small" stripe>
          <el-table-column prop="sort_order" label="排序" width="65" />
          <el-table-column prop="code" label="品类编码" width="115" />
          <el-table-column label="品类名称" min-width="140">
            <template #default="{ row }">
              <strong>{{ row.name }}</strong>
              <el-tag v-if="row.is_system === 1" size="small" type="info" style="margin-left: 6px">内置</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="short_name" label="筛选简称" width="90" />
          <el-table-column label="品类性质" width="110">
            <template #default="{ row }">
              <el-tag size="small" :type="row.category_type === 'SERVICE' ? 'warning' : 'success'">
                {{ row.category_type === 'SERVICE' ? '会所服务' : '实物商品' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="首页馆藏展示" width="115">
            <template #default="{ row }">
              <el-tag size="small" :type="row.show_in_home === 1 ? 'primary' : 'info'">
                {{ row.show_in_home === 1 ? '展示 Tab' : '不展示' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="product_count" label="关联商品数" width="95" />
          <el-table-column label="状态" width="85">
            <template #default="{ row }">
              <el-tag size="small" :type="row.is_active === 1 ? 'success' : 'danger'">
                {{ row.is_active === 1 ? '启用中' : '已停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="description" label="品类说明" min-width="170" />
          <el-table-column label="操作" width="180" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" link size="small" @click="openEditCategoryModal(row)">编辑</el-button>
              <el-button
                :type="row.is_active === 1 ? 'warning' : 'success'"
                link
                size="small"
                @click="toggleCategoryActive(row)"
              >
                {{ row.is_active === 1 ? '停用' : '启用' }}
              </el-button>
              <el-button
                v-if="row.is_system !== 1"
                type="danger"
                link
                size="small"
                @click="handleDeleteCategory(row)"
              >
                删除
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <!-- 1. 采购入库 / 报损出库弹窗 -->
    <el-dialog
      v-model="adjustDialog"
      :title="adjustForm.changeType === 'PURCHASE_IN' ? '采购入库登记' : '报损 / 内部领用出库登记'"
      width="460px"
    >
      <el-form label-width="110px">
        <el-form-item label="商品名称">
          <strong>{{ currentProd?.name }}</strong>（当前库存：{{ currentProd?.stock_qty }} {{ currentProd?.unit }}）
        </el-form-item>
        <el-form-item :label="adjustForm.changeType === 'PURCHASE_IN' ? '入库数量' : '出库数量'">
          <el-input-number v-model="adjustForm.quantity" :min="1" :max="999" />
        </el-form-item>
        <el-form-item label="采购成本单价" v-if="adjustForm.changeType === 'PURCHASE_IN'">
          <el-input-number v-model="adjustForm.unitCost" :min="0" :step="50" />
        </el-form-item>
        <el-form-item label="安全库存预警线">
          <el-input-number v-model="adjustForm.minSafetyStock" :min="1" :max="500" />
        </el-form-item>
        <el-form-item label="批次/事由说明">
          <el-input
            v-model="adjustForm.remark"
            placeholder="如：2026秋季茶山直采入库 / 包厢品鉴损耗"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="adjustDialog = false">取消</el-button>
        <el-button type="primary" @click="submitAdjust">确认登记</el-button>
      </template>
    </el-dialog>

    <!-- 2. 新建实物盘点单工作台弹窗 -->
    <el-dialog v-model="stocktakeDialog" title="新建库藏实物盘点单（输入实盘数量自动核算盈亏并平账）" width="820px">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px">
        <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap; flex: 1; min-width: 0">
          <span>盘点品类范围：</span>
          <el-select v-model="stocktakeScope" size="small" style="width: 165px" @change="initStocktakeItems">
            <el-option label="全部实物库藏" value="ALL" />
            <el-option
              v-for="cat in physicalCategories"
              :key="cat.code"
              :label="`${cat.name} (${cat.code})`"
              :value="cat.code"
            />
          </el-select>
          <el-input v-model="stocktakeRemark" size="small" placeholder="盘点说明（如：月末酒窖与雪茄房例行盘点）" style="width: 100%; max-width: 280px" />
        </div>
        <div style="font-size: 12px">
          当前盘点差异项：<strong style="color: var(--vermilion)">{{ stocktakeDiffCount }}</strong> 项
        </div>
      </div>

      <el-table :data="stocktakeDraftItems" size="small" max-height="380" border>
        <el-table-column prop="sku_code" label="SKU" width="95" />
        <el-table-column prop="name" label="商品名称" min-width="165" />
        <el-table-column label="账面库存" width="90">
          <template #default="{ row }">
            <span style="font-family: var(--font-num); font-weight: 600">{{ row.systemQty }} {{ row.unit }}</span>
          </template>
        </el-table-column>
        <el-table-column label="实盘数量" width="135">
          <template #default="{ row }">
            <el-input-number v-model="row.actualQty" :min="0" :max="9999" size="small" style="width: 110px" />
          </template>
        </el-table-column>
        <el-table-column label="盈亏差异" width="100">
          <template #default="{ row }">
            <span
              v-if="row.actualQty - row.systemQty !== 0"
              style="font-weight: 700"
              :style="{ color: row.actualQty - row.systemQty > 0 ? '#4f7842' : 'var(--vermilion)' }"
            >
              {{ row.actualQty - row.systemQty > 0 ? `+${row.actualQty - row.systemQty}` : row.actualQty - row.systemQty }}
              {{ row.unit }}
            </span>
            <span v-else style="color: #999">相符</span>
          </template>
        </el-table-column>
        <el-table-column label="差异原因说明" min-width="150">
          <template #default="{ row }">
            <el-input
              v-model="row.reason"
              size="small"
              :placeholder="row.actualQty === row.systemQty ? '账实相符' : '请填写盘盈/盘亏原因'"
            />
          </template>
        </el-table-column>
      </el-table>

      <template #footer>
        <el-button @click="stocktakeDialog = false">取消</el-button>
        <el-button type="primary" @click="submitStocktake">确认提交盘点单并平账</el-button>
      </template>
    </el-dialog>

    <!-- 3. 盘点单明细查看弹窗 -->
    <el-dialog v-model="detailDialog" :title="`盘点单明细 · ${currentStocktakeDetail?.stocktake?.stocktake_no || ''}`" width="720px">
      <el-table :data="currentStocktakeDetail?.items || []" size="small" stripe>
        <el-table-column prop="sku_code" label="SKU" width="100" />
        <el-table-column prop="product_name" label="商品名称" min-width="170" />
        <el-table-column label="账面数" width="85">
          <template #default="{ row }">{{ row.system_qty }} {{ row.unit }}</template>
        </el-table-column>
        <el-table-column label="实盘数" width="85">
          <template #default="{ row }"><strong>{{ row.actual_qty }}</strong> {{ row.unit }}</template>
        </el-table-column>
        <el-table-column label="盈亏数量" width="90">
          <template #default="{ row }">
            <span :style="{ color: row.diff_qty < 0 ? 'var(--vermilion)' : row.diff_qty > 0 ? '#4f7842' : '#999', fontWeight: 700 }">
              {{ row.diff_qty > 0 ? `+${row.diff_qty}` : row.diff_qty }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="盈亏金额" width="105">
          <template #default="{ row }">¥{{ row.diff_amount }}</template>
        </el-table-column>
        <el-table-column prop="reason" label="原因说明" />
      </el-table>
    </el-dialog>

    <!-- 4. 新增 / 编辑商品 SKU 弹窗 -->
    <el-dialog v-model="newSkuDialog" :title="editingSkuId ? '编辑商品 / 藏品 SKU' : '新增会所商品 / 藏品 SKU'" width="540px">
      <el-form label-position="top" size="small">
        <el-row :gutter="12">
          <el-col :span="10">
            <el-form-item label="品类">
              <el-select v-model="skuForm.category" style="width: 100%">
                <el-option
                  v-for="cat in activeCategories"
                  :key="cat.code"
                  :label="`${cat.name} (${cat.code})`"
                  :value="cat.code"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="14">
            <el-form-item label="商品名称">
              <el-input v-model="skuForm.name" placeholder="如：老班章头春古树熟普" />
            </el-form-item>
          </el-col>
          <el-col :span="14">
            <el-form-item label="年份/产区规格">
              <el-input v-model="skuForm.vintageOrOrigin" placeholder="如：2019年春茶 · 357g/饼" />
            </el-form-item>
          </el-col>
          <el-col :span="10">
            <el-form-item label="计量单位">
              <el-input v-model="skuForm.unit" placeholder="瓶 / 饼 / 罐 / 盒 / 支 / 席" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="销售单价 (¥)">
              <el-input-number v-model="skuForm.price" :min="1" :step="100" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="采购成本价 (¥)">
              <el-input-number v-model="skuForm.costPrice" :min="0" :step="50" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="积分兑换价（0表示不参与兑换）">
              <el-input-number v-model="skuForm.pointsPrice" :min="0" :step="100" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12" v-if="!editingSkuId">
            <el-form-item label="初始库存数量">
              <el-input-number v-model="skuForm.stockQty" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12" v-else>
            <el-form-item label="安全库存预警线">
              <el-input-number v-model="skuForm.minSafetyStock" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="商品描述/品鉴笔记">
              <el-input v-model="skuForm.description" placeholder="简要风味特点、适饮说明或礼盒规格" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="支持会员购买后转寄养入窖 / 雪茄房">
          <el-switch v-model="skuForm.supportCustody" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="newSkuDialog = false">取消</el-button>
        <el-button type="primary" @click="submitSku">{{ editingSkuId ? '保存修改' : '确认建档' }}</el-button>
      </template>
    </el-dialog>

    <!-- 5. 新增 / 编辑商品品类弹窗 -->
    <el-dialog v-model="catDialog" :title="editingCatId ? '编辑商品品类' : '新增商品 / 服务品类'" width="480px">
      <el-form label-width="110px" size="small" @submit.prevent="submitCategory">
        <el-form-item label="品类编码">
          <el-input
            v-model="catForm.code"
            :disabled="Boolean(editingCatId)"
            placeholder="大写字母/数字/下划线，如 TEAWARE"
          />
        </el-form-item>
        <el-form-item label="品类全称">
          <el-input v-model="catForm.name" placeholder="如：紫砂茶器" />
        </el-form-item>
        <el-form-item label="筛选简称">
          <el-input v-model="catForm.shortName" placeholder="2-4字，如：茶器（用于Tab及按钮显示）" />
        </el-form-item>
        <el-form-item label="品类性质">
          <el-radio-group v-model="catForm.categoryType" :disabled="Boolean(editingCatIsSystem)">
            <el-radio-button value="PHYSICAL">实物商品（计入库藏）</el-radio-button>
            <el-radio-button value="SERVICE">会所服务（不扣实物库存）</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="首页馆藏展示">
          <el-switch v-model="catForm.showInHome" active-text="在会员端首页「馆藏雅赏」生成 Tab" />
        </el-form-item>
        <el-form-item label="排序权重">
          <el-input-number v-model="catForm.sortOrder" :min="0" :max="999" />
          <span style="font-size: 11px; color: var(--ink-secondary); margin-left: 8px">数字越小越靠前</span>
        </el-form-item>
        <el-form-item label="品类说明">
          <el-input v-model="catForm.description" placeholder="选填，描述该品类主要商品范围" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="catDialog = false">取消</el-button>
        <el-button type="primary" :loading="catSaving" @click="submitCategory">
          {{ editingCatId ? '保存修改' : '确认创建' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '../api';

const activeTab = ref('stock');
const overview = ref<any>({ summary: {}, categories: [], products: [], logs: [], stocktakes: [] });
const categories = ref<any[]>([]);
const catFilter = ref('ALL');
const onlyLowStock = ref(false);
const showInactive = ref(false);

const categoryNameMap = computed(() => {
  const m: Record<string, string> = {};
  for (const c of categories.value) {
    m[c.code] = c.name;
  }
  return m;
});

const activeCategories = computed(() => categories.value.filter((c) => c.is_active === 1));
const physicalCategories = computed(() =>
  activeCategories.value.filter((c) => c.category_type !== 'SERVICE')
);
const serviceCatCodeSet = computed(() => {
  const set = new Set<string>(['DINING', 'MAHJONG', 'TEAROOM', 'SERVICE']);
  for (const c of categories.value) {
    if (c.category_type === 'SERVICE') set.add(c.code);
  }
  return set;
});

const logTypeLabels: Record<string, string> = {
  PURCHASE_IN: '采购入库',
  SALE_OUT: '消费出库',
  GIFT_OUT: '活动赠礼出库',
  LOSS_OUT: '报损/领用出库',
  STOCKTAKE_ADJUST: '盘点平账修正',
};

const filteredProducts = computed(() => {
  return (overview.value.products || []).filter((p: any) => {
    if (!showInactive.value && p.status === 'INACTIVE') return false;
    const isSvc = p.isServiceCategory || serviceCatCodeSet.value.has(p.category);
    if (catFilter.value === 'SERVICES') {
      return isSvc;
    }
    if (isSvc) return false;
    if (catFilter.value !== 'ALL' && p.category !== catFilter.value) return false;
    if (onlyLowStock.value && !p.isLowStock) return false;
    return true;
  });
});

// 出入库弹窗
const adjustDialog = ref(false);
const currentProd = ref<any>(null);
const adjustForm = ref({
  changeType: 'PURCHASE_IN',
  quantity: 10,
  unitCost: 0,
  minSafetyStock: 10,
  remark: '',
});

// 盘点弹窗
const stocktakeDialog = ref(false);
const stocktakeScope = ref('ALL');
const stocktakeRemark = ref('月末酒窖茶仓与雪茄房实物盘点');
const stocktakeDraftItems = ref<any[]>([]);

const stocktakeDiffCount = computed(
  () => stocktakeDraftItems.value.filter((x) => x.actualQty !== x.systemQty).length
);

// 盘点详情弹窗
const detailDialog = ref(false);
const currentStocktakeDetail = ref<any>(null);

// 新增 / 编辑SKU弹窗
const newSkuDialog = ref(false);
const editingSkuId = ref<number | null>(null);
const skuForm = ref({
  category: 'TEA',
  name: '',
  vintageOrOrigin: '',
  unit: '饼',
  price: 2000,
  costPrice: 1100,
  pointsPrice: 0,
  stockQty: 20,
  minSafetyStock: 10,
  description: '',
  supportCustody: true,
});

function defaultSkuForm() {
  return {
    category: 'TEA',
    name: '',
    vintageOrOrigin: '',
    unit: '饼',
    price: 2000,
    costPrice: 1100,
    pointsPrice: 0,
    stockQty: 20,
    minSafetyStock: 10,
    description: '',
    supportCustody: true,
  };
}

function openCreateSkuModal() {
  editingSkuId.value = null;
  skuForm.value = defaultSkuForm();
  newSkuDialog.value = true;
}

function openEditSkuModal(row: any) {
  editingSkuId.value = row.id;
  skuForm.value = {
    category: row.category,
    name: row.name,
    vintageOrOrigin: row.vintage_or_origin || '',
    unit: row.unit || '件',
    price: Number(row.price || 0),
    costPrice: Number(row.cost_price || 0),
    pointsPrice: Number(row.points_price || 0),
    stockQty: Number(row.stock_qty || 0),
    minSafetyStock: Number(row.min_safety_stock ?? 10),
    description: row.description || '',
    supportCustody: row.support_custody === 1,
  };
  newSkuDialog.value = true;
}

async function toggleProductStatus(row: any) {
  const nextStatus = row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  try {
    await api.updateProduct(row.id, { status: nextStatus });
    ElMessage.success(nextStatus === 'ACTIVE' ? `「${row.name}」已重新上架` : `「${row.name}」已下架停售`);
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function loadAll() {
  const [ov, cats] = await Promise.all([
    api.getInventoryOverview(),
    api.getProductCategories(true),
  ]);
  overview.value = ov;
  categories.value = (cats as any[]) || (ov as any).categories || [];
}

// 品类管理弹窗
const catDialog = ref(false);
const catSaving = ref(false);
const editingCatId = ref<number | null>(null);
const editingCatIsSystem = ref(false);
const catForm = ref({
  code: '',
  name: '',
  shortName: '',
  categoryType: 'PHYSICAL' as 'PHYSICAL' | 'SERVICE',
  showInHome: true,
  sortOrder: 100,
  description: '',
});

function openCreateCategoryModal() {
  editingCatId.value = null;
  editingCatIsSystem.value = false;
  catForm.value = {
    code: '',
    name: '',
    shortName: '',
    categoryType: 'PHYSICAL',
    showInHome: true,
    sortOrder: 100,
    description: '',
  };
  catDialog.value = true;
}

function openEditCategoryModal(row: any) {
  editingCatId.value = row.id;
  editingCatIsSystem.value = row.is_system === 1;
  catForm.value = {
    code: row.code,
    name: row.name,
    shortName: row.short_name || '',
    categoryType: row.category_type === 'SERVICE' ? 'SERVICE' : 'PHYSICAL',
    showInHome: row.show_in_home === 1,
    sortOrder: Number(row.sort_order ?? 100),
    description: row.description || '',
  };
  catDialog.value = true;
}

async function submitCategory() {
  if (!catForm.value.name.trim()) {
    ElMessage.warning('请填写品类名称');
    return;
  }
  catSaving.value = true;
  try {
    if (editingCatId.value) {
      await api.updateProductCategory(editingCatId.value, {
        name: catForm.value.name.trim(),
        shortName: catForm.value.shortName.trim(),
        categoryType: catForm.value.categoryType,
        showInHome: catForm.value.showInHome,
        sortOrder: catForm.value.sortOrder,
        description: catForm.value.description.trim(),
      });
      ElMessage.success('品类信息已更新');
    } else {
      await api.createProductCategory({
        code: catForm.value.code.trim().toUpperCase(),
        name: catForm.value.name.trim(),
        shortName: catForm.value.shortName.trim(),
        categoryType: catForm.value.categoryType,
        showInHome: catForm.value.showInHome,
        sortOrder: catForm.value.sortOrder,
        description: catForm.value.description.trim(),
      });
      ElMessage.success('新品类创建成功');
    }
    catDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  } finally {
    catSaving.value = false;
  }
}

async function toggleCategoryActive(row: any) {
  const nextActive = row.is_active !== 1;
  try {
    await api.updateProductCategory(row.id, { isActive: nextActive });
    ElMessage.success(nextActive ? `品类「${row.name}」已启用` : `品类「${row.name}」已停用`);
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function handleDeleteCategory(row: any) {
  try {
    await ElMessageBox.confirm(`确认删除自定义品类「${row.name} (${row.code})」？`, '删除品类确认');
    await api.deleteProductCategory(row.id);
    ElMessage.success('品类已删除');
    await loadAll();
  } catch (e: any) {
    if (e !== 'cancel') ElMessage.error(e.message);
  }
}

function openAdjustModal(row: any, changeType: string) {
  currentProd.value = row;
  adjustForm.value = {
    changeType,
    quantity: 5,
    unitCost: row.cost_price || Math.round(row.price * 0.55),
    minSafetyStock: row.min_safety_stock || 10,
    remark: changeType === 'PURCHASE_IN' ? '新批次采购入库' : '包厢侍茶/侍酒领用核减',
  };
  adjustDialog.value = true;
}

async function submitAdjust() {
  try {
    await api.adjustInventory({
      productId: currentProd.value.id,
      ...adjustForm.value,
      operatorName: '采购库管主管',
    });
    ElMessage.success('库存变动已登记');
    adjustDialog.value = false;
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

function openNewStocktakeModal() {
  stocktakeScope.value = 'ALL';
  initStocktakeItems();
  stocktakeDialog.value = true;
}

function initStocktakeItems() {
  const list = (overview.value.products || []).filter((p: any) => {
    const isSvc = p.isServiceCategory || serviceCatCodeSet.value.has(p.category);
    if (isSvc) return false;
    if (stocktakeScope.value !== 'ALL' && p.category !== stocktakeScope.value) return false;
    return true;
  });
  stocktakeDraftItems.value = list.map((p: any) => ({
    productId: p.id,
    sku_code: p.sku_code,
    name: p.name,
    unit: p.unit,
    systemQty: p.stock_qty,
    actualQty: p.stock_qty,
    reason: '',
  }));
}

async function submitStocktake() {
  try {
    const res: any = await api.createStocktake({
      scopeCategory: stocktakeScope.value,
      operatorName: '库管主管',
      remark: stocktakeRemark.value,
      items: stocktakeDraftItems.value,
    });
    ElMessage.success(`盘点单 ${res.stocktake_no} 已生成并完成账实平账修正！`);
    stocktakeDialog.value = false;
    activeTab.value = 'stocktake';
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

async function viewStocktakeDetail(row: any) {
  currentStocktakeDetail.value = await api.getStocktakeDetail(row.id);
  detailDialog.value = true;
}

async function submitSku() {
  if (!skuForm.value.name.trim()) {
    ElMessage.warning('请填写商品名称');
    return;
  }
  try {
    const payload = {
      ...skuForm.value,
      pointsPrice: skuForm.value.pointsPrice > 0 ? skuForm.value.pointsPrice : null,
    };
    if (editingSkuId.value) {
      await api.updateProduct(editingSkuId.value, payload);
      ElMessage.success('商品 SKU 信息已更新');
    } else {
      await api.createProduct(payload);
      ElMessage.success('新商品 SKU 已建档入库');
    }
    newSkuDialog.value = false;
    editingSkuId.value = null;
    skuForm.value = defaultSkuForm();
    await loadAll();
  } catch (e: any) {
    ElMessage.error(e.message);
  }
}

onMounted(loadAll);
</script>
