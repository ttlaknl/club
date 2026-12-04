import axios from 'axios';

export const ADMIN_TOKEN_KEY = 'lanting_admin_token';
export const ADMIN_STAFF_KEY = 'lanting_admin_staff';

const http = axios.create({
  baseURL: '/api',
  timeout: 15000,
});

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(ADMIN_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

http.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const msg = err?.response?.data?.error || err.message || '请求失败';
    return Promise.reject(new Error(msg));
  }
);

export const api = {
  // 员工登录与身份核验
  staffLogin: (data: { username: string; password: string }): Promise<any> =>
    http.post('/admin/login', data) as any,
  getMe: (): Promise<any> => http.get('/admin/me') as any,
  changeMyPassword: (data: { oldPassword: string; newPassword: string }): Promise<any> =>
    http.put('/admin/me/password', data) as any,

  // 驾驶舱 & 老板简报
  getDashboard: (): Promise<any> => http.get('/admin/dashboard') as any,
  getBossBriefing: (date?: string): Promise<any> =>
    http.get('/admin/boss-briefing', { params: { date } }) as any,

  // 会员 & 安全管理
  getMembers: (q?: string): Promise<any[]> =>
    http.get('/admin/members', { params: { q } }) as any,
  createMember: (data: any): Promise<any> => http.post('/admin/members', data) as any,
  bindMemberReferrer: (
    id: number,
    data: { referrerId: number | null; operatorName?: string }
  ): Promise<any> => http.put(`/admin/members/${id}/referrer`, data) as any,
  rechargeMember: (id: number, data: any): Promise<any> =>
    http.post(`/admin/members/${id}/recharge`, data) as any,
  decryptMemberPhone: (
    id: number,
    data: { superDecryptPassword: string; reason: string }
  ): Promise<any> => http.post(`/admin/members/${id}/decrypt-phone`, data) as any,
  resetPayPassword: (
    id: number,
    data: { newPayPassword: string; operatorName?: string }
  ): Promise<any> => http.post(`/admin/members/${id}/reset-pay-password`, data) as any,
  settleCreditTab: (
    id: number,
    data: { operatorName?: string; paymentChannel: string }
  ): Promise<any> => http.post(`/admin/members/${id}/settle-credit`, data) as any,

  // 族谱 & 积分规则 & 审计
  getReferralTree: (): Promise<any[]> => http.get('/admin/referral-tree') as any,
  getReferralConfigs: (): Promise<any[]> => http.get('/admin/referral-configs') as any,
  updateReferralConfig: (id: number, data: any): Promise<any> =>
    http.put(`/admin/referral-configs/${id}`, data) as any,
  getTransfers: (): Promise<any[]> => http.get('/admin/transfers') as any,
  getAuditLogs: (): Promise<any[]> => http.get('/admin/audit-logs') as any,

  // 预订排期 & 房间编制管理 & 候补 & 推送/短信日志
  getAvailability: (date: string): Promise<any> =>
    http.get('/bookings/availability', { params: { date } }) as any,
  getVenues: (): Promise<any[]> => http.get('/bookings/venues') as any,
  createVenue: (data: any): Promise<any> => http.post('/bookings/venues', data) as any,
  updateVenue: (id: number, data: any): Promise<any> => http.put(`/bookings/venues/${id}`, data) as any,
  deleteVenue: (id: number): Promise<any> => http.delete(`/bookings/venues/${id}`) as any,
  getBookings: (params?: string | { date?: string; memberId?: number; status?: string }): Promise<any[]> =>
    http.get('/bookings', {
      params: typeof params === 'string' ? { date: params } : params,
    }) as any,
  createBooking: (data: any): Promise<any> => http.post('/bookings', data) as any,
  cancelBooking: (id: number, forfeitOnLateCancel = true): Promise<any> =>
    http.post(`/bookings/${id}/cancel`, { forfeitOnLateCancel }) as any,
  getWaitlists: (): Promise<any[]> => http.get('/bookings/waitlist') as any,
  getBookingNotifications: (): Promise<any> => http.get('/bookings/notifications') as any,
  markNotificationRead: (id: number): Promise<any> => http.post(`/bookings/notifications/${id}/read`) as any,
  markAllNotificationsRead: (): Promise<any> => http.post('/bookings/notifications/read-all') as any,
  getSmsLogs: (): Promise<any[]> => http.get('/bookings/sms-logs') as any,

  // POS & 商品 & 品类 & 手机移动收银
  getProductCategories: (includeInactive = false): Promise<any[]> =>
    http.get('/pos/categories', { params: { includeInactive: includeInactive ? '1' : undefined } }) as any,
  createProductCategory: (data: any): Promise<any> => http.post('/pos/categories', data) as any,
  updateProductCategory: (id: number, data: any): Promise<any> => http.put(`/pos/categories/${id}`, data) as any,
  deleteProductCategory: (id: number): Promise<any> => http.delete(`/pos/categories/${id}`) as any,
  getPointsRule: (category = 'ALL'): Promise<any> =>
    http.get('/pos/points-rule', { params: { category } }) as any,
  getProducts: (category?: string, includeInactive = false): Promise<any[]> =>
    http.get('/pos/products', { params: { category, includeInactive: includeInactive ? '1' : undefined } }) as any,
  createProduct: (data: any): Promise<any> => http.post('/pos/products', data) as any,
  updateProduct: (id: number, data: any): Promise<any> => http.put(`/pos/products/${id}`, data) as any,
  previewOrder: (data: any): Promise<any> => http.post('/pos/preview', data) as any,
  createOrder: (data: any): Promise<any> => http.post('/pos/orders', data) as any,
  createPayOrder: (data: {
    memberId: number;
    payChannel: 'WECHAT' | 'ALIPAY';
    payMode?: 'NATIVE_QR' | 'AUTH_CODE';
    authCode?: string;
    orderPayload: any;
  }): Promise<any> => http.post('/pos/pay-orders', data) as any,
  getPayOrderStatus: (payOrderNo: string): Promise<any> =>
    http.get(`/pos/pay-orders/${encodeURIComponent(payOrderNo)}/status`) as any,
  confirmPayOrder: (payOrderNo: string): Promise<any> =>
    http.post(`/pos/pay-orders/${encodeURIComponent(payOrderNo)}/confirm`) as any,
  cancelPayOrder: (payOrderNo: string): Promise<any> =>
    http.post(`/pos/pay-orders/${encodeURIComponent(payOrderNo)}/cancel`) as any,
  inspectMemberCode: (data: { dynamicToken?: string; memberQuery?: string }): Promise<any> =>
    http.post('/pos/inspect-code', data) as any,
  mobileDeposit: (data: any): Promise<any> => http.post('/pos/mobile-deposit', data) as any,
  scanAndBill: (data: any): Promise<any> => http.post('/pos/scan-and-bill', data) as any,
  getVerificationStatus: (id: number): Promise<any> =>
    http.get(`/pos/verifications/${id}/status`) as any,
  getOrders: (): Promise<any[]> => http.get('/pos/orders') as any,
  refundOrder: (id: number, data: { operatorName?: string; reason: string }): Promise<any> =>
    http.post(`/pos/orders/${id}/refund`, data) as any,

  // 存酒存茶 & 雪茄吧
  getWineTeaCustodies: (): Promise<any[]> => http.get('/custody/wine-tea') as any,
  takeWineTea: (id: number, data: any): Promise<any> =>
    http.post(`/custody/wine-tea/${id}/take`, data) as any,
  depositWineTea: (data: any): Promise<any> =>
    http.post('/custody/wine-tea/deposit', data) as any,
  getWineTeaLogs: (id: number): Promise<any[]> =>
    http.get(`/custody/wine-tea/${id}/logs`) as any,
  getCigars: (): Promise<any[]> => http.get('/custody/cigars') as any,
  careOrTakeCigar: (id: number, data: any): Promise<any> =>
    http.post(`/custody/cigars/${id}/care-or-take`, data) as any,
  getCigarLogs: (id: number): Promise<any[]> =>
    http.get(`/custody/cigars/${id}/logs`) as any,
  getCustodyAlerts: (days = 30): Promise<any> =>
    http.get('/custody/alerts', { params: { days } }) as any,

  // 1. 店名与会所品牌自定义设置 & 支付短信网关配置
  getClubSettings: (): Promise<any> => http.get('/admin/settings') as any,
  updateClubSettings: (data: any): Promise<any> => http.put('/admin/settings', data) as any,
  getGatewayConfigs: (): Promise<any> => http.get('/admin/gateways') as any,
  updateGatewayConfig: (key: string, data: any): Promise<any> =>
    http.put(`/admin/gateways/${key}`, data) as any,
  validateGatewayConfig: (key: string): Promise<any> =>
    http.post(`/admin/gateways/${key}/validate`) as any,

  // 2. 多级角色与员工账号权限管理
  getRoles: (): Promise<any[]> => http.get('/admin/roles') as any,
  updateRole: (id: number, data: any): Promise<any> =>
    http.put(`/admin/roles/${id}`, data) as any,
  getStaffList: (): Promise<any[]> => http.get('/admin/staff') as any,
  createStaff: (data: any): Promise<any> => http.post('/admin/staff', data) as any,
  updateStaff: (id: number, data: any): Promise<any> =>
    http.put(`/admin/staff/${id}`, data) as any,

  // 4. 营销活动管理（赠送积分、现金礼金、实物礼品）
  getCampaigns: (): Promise<any[]> => http.get('/admin/campaigns') as any,
  createCampaign: (data: any): Promise<any> => http.post('/admin/campaigns', data) as any,
  updateCampaign: (id: number, data: any): Promise<any> =>
    http.put(`/admin/campaigns/${id}`, data) as any,
  deleteCampaign: (id: number): Promise<any> =>
    http.delete(`/admin/campaigns/${id}`) as any,

  // 5. 线上储值审核、线上购藏审核、日结交接班对账 & 沉睡贵宾关怀预警
  getRechargeRequests: (status?: string): Promise<any[]> =>
    http.get('/admin/recharge-requests', { params: { status } }) as any,
  confirmRechargeRequest: (id: number, data?: { operatorName?: string }): Promise<any> =>
    http.post(`/admin/recharge-requests/${id}/confirm`, data || {}) as any,
  rejectRechargeRequest: (id: number, data?: { reason?: string }): Promise<any> =>
    http.post(`/admin/recharge-requests/${id}/reject`, data || {}) as any,
  getOnlineOrders: (status?: string): Promise<any[]> =>
    http.get('/admin/online-orders', { params: { status } }) as any,
  confirmOnlineOrder: (id: number, data?: { operatorName?: string }): Promise<any> =>
    http.post(`/admin/online-orders/${id}/confirm`, data || {}) as any,
  rejectOnlineOrder: (id: number, data?: { reason?: string }): Promise<any> =>
    http.post(`/admin/online-orders/${id}/reject`, data || {}) as any,
  getShiftSettlementPreview: (date?: string): Promise<any> =>
    http.get('/admin/shift-settlements/preview', { params: { date } }) as any,
  getShiftSettlements: (): Promise<any[]> => http.get('/admin/shift-settlements') as any,
  createShiftSettlement: (data: { shiftDate?: string; remark?: string }): Promise<any> =>
    http.post('/admin/shift-settlements', data) as any,
  getCareAlerts: (days = 30): Promise<any> =>
    http.get('/admin/care-alerts', { params: { days } }) as any,

  // 5. 库存台账与盘点管理
  getInventoryOverview: (): Promise<any> => http.get('/admin/inventory/overview') as any,
  adjustInventory: (data: any): Promise<any> => http.post('/admin/inventory/adjust', data) as any,
  createStocktake: (data: any): Promise<any> =>
    http.post('/admin/inventory/stocktakes', data) as any,
  getStocktakeDetail: (id: number): Promise<any> =>
    http.get(`/admin/inventory/stocktakes/${id}`) as any,
};
