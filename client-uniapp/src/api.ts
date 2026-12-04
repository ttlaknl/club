import axios from 'axios';

export const MEMBER_TOKEN_KEY = 'lanting_member_token';
export const WX_SIM_OPENID_KEY = 'lanting_sim_wx_openid';
export const WX_MANUAL_LOGOUT_KEY = 'lanting_manual_logout';

export function getOrCreateSimWxOpenId(): string {
  let id = localStorage.getItem(WX_SIM_OPENID_KEY);
  if (!id) {
    const rand = Math.random().toString(36).slice(2, 10);
    id = `sim_wx_${Date.now().toString(36)}_${rand}`;
    localStorage.setItem(WX_SIM_OPENID_KEY, id);
  }
  return id;
}

const http = axios.create({
  baseURL: '/api',
  timeout: 15000,
});

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(MEMBER_TOKEN_KEY);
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

export const clientApi = {
  getClubSettings: (): Promise<any> => http.get('/members/club-settings') as any,
  getCampaigns: (): Promise<any[]> => http.get('/members/campaigns') as any,
  login: (data: { phone: string; payPassword: string; wxBindToken?: string; wxOpenId?: string }): Promise<any> =>
    http.post('/members/login', data) as any,
  getWechatAuthUrl: (redirectUri: string, state = 'LANTING_WX_AUTH'): Promise<any> =>
    http.get('/members/wechat/auth-url', { params: { redirectUri, state } }) as any,
  wechatLogin: (data: { code?: string; wxOpenId?: string; wxUnionId?: string }): Promise<any> =>
    http.post('/members/wechat/login', data) as any,
  bindWechat: (
    id: number,
    data: { code?: string; wxOpenId?: string; wxUnionId?: string; wxBindToken?: string }
  ): Promise<any> => http.post(`/members/${id}/wechat/bind`, data) as any,
  unbindWechat: (id: number): Promise<any> => http.post(`/members/${id}/wechat/unbind`) as any,
  getMe: (): Promise<any> => http.get('/members/me') as any,
  sendSmsCode: (data: {
    memberId?: number;
    phone?: string;
    purpose?: 'SMS_LOGIN_CODE' | 'SMS_RESET_PWD' | 'SMS_VERIFY_CODE';
  }): Promise<any> => http.post('/members/send-sms-code', data) as any,
  smsLogin: (data: { phone: string; code: string; wxBindToken?: string }): Promise<any> =>
    http.post('/members/sms-login', data) as any,
  resetPayPassword: (data: { phone: string; code: string; newPassword: string }): Promise<any> =>
    http.post('/members/reset-pay-password', data) as any,
  miniappLogin: (data: { code?: string; wxOpenId?: string; wxUnionId?: string }): Promise<any> =>
    http.post('/members/wechat-miniapp/login', data) as any,
  miniappPhoneLogin: (data: {
    phoneCode?: string;
    loginCode?: string;
    simPhone?: string;
    inviteCode?: string;
  }): Promise<any> => http.post('/members/wechat-miniapp/phone-login', data) as any,
  registerMember: (data: any): Promise<any> => http.post('/members/register', data) as any,
  getInviterByCode: (code: string): Promise<any> => http.get(`/members/by-invite/${encodeURIComponent(code)}`) as any,
  getOverview: (id: number): Promise<any> => http.get(`/members/${id}/overview`) as any,
  getDirectReferrals: (id: number): Promise<any> => http.get(`/members/${id}/referrals`) as any,
  issueDynamicCode: (id: number): Promise<any> => http.post(`/members/${id}/dynamic-code`) as any,
  getPendingVerifications: (id: number): Promise<any[]> =>
    http.get(`/members/${id}/pending-verifications`) as any,
  confirmPayment: (id: number, data: { verificationId: number; payPassword: string }): Promise<any> =>
    http.post(`/members/${id}/confirm-payment`, data) as any,
  cancelPayment: (id: number, data: { verificationId: number }): Promise<any> =>
    http.post(`/members/${id}/cancel-payment`, data) as any,
  transferAsset: (id: number, data: any): Promise<any> =>
    http.post(`/members/${id}/transfer`, data) as any,
  submitRechargeRequest: (
    id: number,
    data: { principalAmount: number; campaignId?: number; paymentChannel: string; remark?: string }
  ): Promise<any> => http.post(`/members/${id}/recharge-request`, data) as any,
  getRechargeRequests: (id: number): Promise<any[]> =>
    http.get(`/members/${id}/recharge-requests`) as any,
  updatePreferences: (
    id: number,
    data: {
      name?: string;
      honorific?: string;
      birthday?: string;
      city?: string;
      teaPreference?: string;
      verifyPreference?: string;
      dietaryTags?: string[];
      dietaryNotes?: string;
    }
  ): Promise<any> => http.put(`/members/${id}/preferences`, data) as any,
  updatePayPassword: (
    id: number,
    data: { oldPassword: string; newPassword: string }
  ): Promise<any> => http.put(`/members/${id}/pay-password`, data) as any,
  resetPayPasswordBySms: (
    id: number,
    data: { code: string; newPassword: string }
  ): Promise<any> => http.post(`/members/${id}/reset-pay-password-by-sms`, data) as any,

  // 预订与我的行程
  getAvailability: (date: string): Promise<any> =>
    http.get('/bookings/availability', { params: { date } }) as any,
  getMyBookings: (): Promise<any> => http.get('/bookings/my') as any,
  createBooking: (data: any): Promise<any> => http.post('/bookings', data) as any,
  cancelBooking: (id: number): Promise<any> =>
    http.post(`/bookings/${id}/cancel`, { forfeitOnLateCancel: true }) as any,
  joinWaitlist: (data: any): Promise<any> => http.post('/bookings/waitlist', data) as any,
  cancelWaitlist: (id: number): Promise<any> => http.post(`/bookings/waitlist/${id}/cancel`) as any,

  // 商品、品类、在线购藏与积分兑换
  getProductCategories: (): Promise<any[]> => http.get('/pos/categories') as any,
  getProducts: (category?: string): Promise<any[]> =>
    http.get('/pos/products', { params: { category } }) as any,
  getPointsRule: (): Promise<any> => http.get('/pos/points-rule') as any,
  previewOrder: (data: any): Promise<any> => http.post('/pos/preview', data) as any,
  placeMemberOrder: (data: any): Promise<any> => http.post('/pos/orders', data) as any,
  createOnlineOrder: (data: any): Promise<any> => http.post('/pos/online-orders', data) as any,
  cancelOnlineOrder: (id: number): Promise<any> => http.post(`/pos/online-orders/${id}/cancel`) as any,
  exchangePointsProduct: (data: any): Promise<any> => http.post('/pos/orders', data) as any,

  // 雪茄品鉴手账
  addTastingNote: (data: any): Promise<any> => http.post('/custody/tasting-notes', data) as any,

  // 支付网关公开配置状态
  getGatewayPublicStatus: (): Promise<any> => http.get('/admin/gateways/public-status') as any,
};
