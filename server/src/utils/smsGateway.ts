import { restorePhone, maskDisplayPhone } from './phoneCipher';

export interface SmsDispatchResult {
  success: boolean;
  maskedTarget: string;
  obfuscatedTarget: string;
  templateCode: string;
  dispatchedAt: string;
  // 注意：真实手机号绝不返回给前端或落入普通日志
}

/**
 * 模拟运营商短信网关底层服务
 * 当系统需要给会员发验证码、订房通知、消费验证提醒时：
 * 在本函数作用域内调用 restorePhone() 瞬态还原出真实 11 位号码并调用网关，
 * 函数退出后真实号码即从内存销毁，系统日志仅记录混淆码。
 */
export function dispatchSmsSecurely(
  obfuscatedPhone: string,
  templateCode: string,
  params: Record<string, string | number>
): SmsDispatchResult {
  // 瞬态还原真实手机号（仅存在于局部栈内存用于投递运营商API）
  let realPhoneTransient: string | null = restorePhone(obfuscatedPhone);

  // [生产环境此处对接阿里云/腾讯云短信 SDK，传入 realPhoneTransient]
  const gatewaySimulatedSuccess = /^1\d{10}$/.test(realPhoneTransient);

  // 发完立即释放引用
  realPhoneTransient = null;

  return {
    success: gatewaySimulatedSuccess,
    maskedTarget: maskDisplayPhone(obfuscatedPhone),
    obfuscatedTarget: obfuscatedPhone,
    templateCode,
    dispatchedAt: new Date().toISOString(),
  };
}
