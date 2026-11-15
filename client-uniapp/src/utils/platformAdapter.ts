/**
 * 多端适配层：一套代码无缝运行于
 * 1. 微信小程序 (MP-WEIXIN)
 * 2. 微信公众号 H5 (H5-WECHAT)
 * 3. 支付宝小程序 & 生活号 (MP-ALIPAY)
 */

export type ClientChannel = 'MP-WEIXIN' | 'H5-WECHAT' | 'MP-ALIPAY';

export function getChannelDisplayInfo(channel: ClientChannel) {
  // 生产环境编译至微信/支付宝小程序时使用 uni-app 条件编译调用对应原生接口：
  // #ifdef MP-WEIXIN -> wx.login / wx.requestPayment
  // #ifdef MP-ALIPAY -> my.getAuthCode / my.tradePay
  // #ifdef H5 -> 微信 JS-SDK / 支付宝生活号 H5 桥接
  const map: Record<ClientChannel, { label: string; payTitle: string; badgeColor: string }> = {
    'MP-WEIXIN': {
      label: '微信小程序',
      payTitle: '微信支付 / 会员储值',
      badgeColor: '#07c160',
    },
    'H5-WECHAT': {
      label: '微信公众号 H5',
      payTitle: '公众号模板通知已连通',
      badgeColor: '#2aae67',
    },
    'MP-ALIPAY': {
      label: '支付宝小程序 / 生活号',
      payTitle: '支付宝 / 会员储值',
      badgeColor: '#1677ff',
    },
  };
  return map[channel];
}
