import axios from 'axios';

export const MEMBER_TOKEN_KEY = 'lanting_member_token';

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
  login: (data: { phone: string; payPassword: string }): Promise<any> =>
    http.post('/members/login', data) as any,
  getMe: (): Promise<any> => http.get('/members/me') as any,
  sendSmsCode: (data: { memberId?: number; phone?: string }): Promise<any> =>
    http.post('/members/send-sms-code', data) as any,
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
  recharge: (
    id: number,
    data: { principalAmount: number; bonusAmount?: number; campaignId?: number; paymentChannel: string }
  ): Promise<any> => http.post(`/members/${id}/recharge`, data) as any,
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

  // 预订与我的行程
  getAvailability: (date: string): Promise<any> =>
    http.get('/bookings/availability', { params: { date } }) as any,
  getMyBookings: (): Promise<any> => http.get('/bookings/my') as any,
  createBooking: (data: any): Promise<any> => http.post('/bookings', data) as any,
  cancelBooking: (id: number): Promise<any> =>
    http.post(`/bookings/${id}/cancel`, { forfeitOnLateCancel: true }) as any,
  joinWaitlist: (data: any): Promise<any> => http.post('/bookings/waitlist', data) as any,
  cancelWaitlist: (id: number): Promise<any> => http.post(`/bookings/waitlist/${id}/cancel`) as any,

  // 商品与积分兑换
  getProducts: (category?: string): Promise<any[]> =>
    http.get('/pos/products', { params: { category } }) as any,
  getPointsRule: (): Promise<any> => http.get('/pos/points-rule') as any,
  exchangePointsProduct: (data: any): Promise<any> => http.post('/pos/orders', data) as any,

  // 雪茄品鉴手账
  addTastingNote: (data: any): Promise<any> => http.post('/custody/tasting-notes', data) as any,
};
