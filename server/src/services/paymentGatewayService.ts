import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db, withTransaction } from '../db/database';
import { generateBizNo } from '../utils/security';
import { getGatewayRuntimeConfig } from './gatewayConfigService';
import { CreateOrderPayload, executeOrderSettlement, previewOrderCalculation } from './orderService';

export type ExternalScanPayChannel = 'WECHAT' | 'ALIPAY';
export type ScanPayMode = 'NATIVE_QR' | 'AUTH_CODE';

function formatTimestampCn(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}

function normalizePem(raw: string, kind: 'PRIVATE' | 'PUBLIC'): string {
  const clean = String(raw || '').replace(/\\n/g, '\n').trim();
  if (!clean) return '';
  if (clean.includes('-----BEGIN ')) return clean;
  const header = kind === 'PRIVATE' ? 'PRIVATE KEY' : 'PUBLIC KEY';
  const lines = clean.replace(/\s+/g, '').match(/.{1,64}/g) || [];
  return `-----BEGIN ${header}-----\n${lines.join('\n')}\n-----END ${header}-----`;
}

export function detectAuthCodeChannel(authCode: string): ExternalScanPayChannel | null {
  const code = String(authCode || '').trim();
  if (/^1[0-5]\d{16}$/.test(code)) return 'WECHAT';
  if (/^(2[5-9]|30)\d{14,22}$/.test(code)) return 'ALIPAY';
  return null;
}

function buildAlipaySignContent(params: Record<string, string>): string {
  return Object.keys(params)
    .filter((k) => k !== 'sign' && params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

function signRsaSha256(content: string, rawPrivateKey: string, channelLabel: string): string {
  try {
    const pem = normalizePem(rawPrivateKey, 'PRIVATE');
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(content, 'utf8');
    return signer.sign(pem, 'base64');
  } catch {
    throw new Error(`${channelLabel}商户私钥格式无效，请检查【系统配置 → 第三方接口】中的 PEM 私钥配置`);
  }
}

function signAlipayRsa2(params: Record<string, string>, appPrivateKey: string): string {
  return signRsaSha256(buildAlipaySignContent(params), appPrivateKey, '支付宝');
}

function verifyAlipayRsa2(params: Record<string, string>, sign: string, alipayPublicKey: string): boolean {
  if (!sign || !alipayPublicKey) return false;
  const checkParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (k !== 'sign' && k !== 'sign_type' && v !== undefined && v !== '') {
      checkParams[k] = String(v);
    }
  }
  const signContent = Object.keys(checkParams)
    .sort()
    .map((k) => `${k}=${checkParams[k]}`)
    .join('&');
  const pem = normalizePem(alipayPublicKey, 'PUBLIC');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signContent, 'utf8');
  return verifier.verify(pem, sign, 'base64');
}

async function callAlipayApi(
  cfg: Record<string, any>,
  method: string,
  bizContent: Record<string, any>,
  notifyUrl?: string
): Promise<Record<string, any>> {
  const gatewayUrl = String(cfg.gatewayUrl || 'https://openapi.alipay.com/gateway.do').trim();
  const baseParams: Record<string, string> = {
    app_id: String(cfg.appId),
    method,
    format: 'JSON',
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp: formatTimestampCn(),
    version: '1.0',
    biz_content: JSON.stringify(bizContent),
  };
  if (notifyUrl) {
    baseParams.notify_url = notifyUrl;
  }
  const sign = signAlipayRsa2(baseParams, String(cfg.appPrivateKey));
  const form = new URLSearchParams({ ...baseParams, sign });

  const resp = await fetch(gatewayUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: form.toString(),
  });
  const data = (await resp.json()) as any;
  const respKey = `${method.replace(/\./g, '_')}_response`;
  const result = data?.[respKey];
  if (!result) {
    throw new Error('支付宝网关响应异常，请检查网关地址与密钥配置');
  }
  return result;
}

function buildWechatV3AuthHeader(
  method: 'GET' | 'POST',
  pathWithQuery: string,
  bodyStr: string,
  mchId: string,
  certSerialNo: string,
  privateKeyPem: string
): string {
  const ts = String(Math.floor(Date.now() / 1000));
  const nonceStr = crypto.randomBytes(16).toString('hex');
  const message = `${method}\n${pathWithQuery}\n${ts}\n${nonceStr}\n${bodyStr}\n`;
  const signature = signRsaSha256(message, privateKeyPem, '微信支付');
  return `WECHATPAY2-SHA256-RSA2048 mchid="${mchId}",nonce_str="${nonceStr}",signature="${signature}",timestamp="${ts}",serial_no="${certSerialNo}"`;
}

function decryptWechatV3Resource(resource: any, apiV3Key: string): Record<string, any> {
  if (!resource || !apiV3Key || apiV3Key.length !== 32) {
    throw new Error('缺少微信支付 APIv3 密钥或通知密文');
  }
  const ciphertextBuf = Buffer.from(String(resource.ciphertext || ''), 'base64');
  const authTag = ciphertextBuf.subarray(ciphertextBuf.length - 16);
  const data = ciphertextBuf.subarray(0, ciphertextBuf.length - 16);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    Buffer.from(apiV3Key, 'utf8'),
    Buffer.from(String(resource.nonce || ''), 'utf8')
  );
  if (resource.associated_data) {
    decipher.setAAD(Buffer.from(String(resource.associated_data), 'utf8'));
  }
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  return JSON.parse(plain);
}

async function finalizePaymentOrderAtomic(payOrderNo: string, tradeNo = '') {
  return withTransaction(async () => {
    const payRow = await db.get<any>('SELECT * FROM payment_orders WHERE pay_order_no = ? FOR UPDATE', [
      payOrderNo,
    ]);
    if (!payRow) throw new Error('待支付单不存在');

    if (payRow.status === 'PAID' && payRow.order_id) {
      const existingOrder = await db.get('SELECT * FROM orders WHERE id = ?', [payRow.order_id]);
      return {
        status: 'PAID',
        payOrderNo: payRow.pay_order_no,
        payChannel: payRow.pay_channel,
        amount: payRow.amount,
        gatewayMode: payRow.gateway_mode,
        order: existingOrder,
        alreadySettled: true,
      };
    }

    if (payRow.status !== 'PENDING') {
      throw new Error(`支付单当前状态为 ${payRow.status}，无法完成入账`);
    }

    const payload = JSON.parse(payRow.order_payload) as CreateOrderPayload;
    const settled = await executeOrderSettlement(payRow.member_id, {
      ...payload,
      payChannel: payRow.pay_channel as ExternalScanPayChannel,
      operatorName: payload.operatorName || payRow.operator_name || '扫码收银台',
    });

    const settledOrderId = Number((settled.order as any).id);
    const upd = await db.run(
      "UPDATE payment_orders SET status = 'PAID', trade_no = ?, order_id = ?, paid_at = NOW() WHERE id = ? AND status = 'PENDING'",
      [tradeNo || payRow.trade_no || '', settledOrderId, payRow.id]
    );
    if (upd.changes !== 1) {
      throw new Error('支付单状态并发变更，请勿重复核销');
    }

    return {
      status: 'PAID',
      payOrderNo: payRow.pay_order_no,
      payChannel: payRow.pay_channel,
      amount: payRow.amount,
      gatewayMode: payRow.gateway_mode,
      ...settled,
    };
  });
}

/**
 * 发起微信 / 支付宝扫码收款预下单（支持主扫 Native 二维码 与 被扫客人付款码）
 */
export async function createScanPayOrder(input: {
  memberId: number;
  payChannel: ExternalScanPayChannel;
  payMode?: ScanPayMode;
  authCode?: string;
  orderPayload: CreateOrderPayload;
  operatorName?: string;
}) {
  const channel = String(input.payChannel || '').toUpperCase() as ExternalScanPayChannel;
  if (!['WECHAT', 'ALIPAY'].includes(channel)) {
    throw new Error('扫码付仅支持微信 (WECHAT) 或支付宝 (ALIPAY) 通道');
  }
  const payMode: ScanPayMode = input.payMode === 'AUTH_CODE' ? 'AUTH_CODE' : 'NATIVE_QR';
  const authCode = String(input.authCode || '').trim();

  if (payMode === 'AUTH_CODE') {
    const detected = detectAuthCodeChannel(authCode);
    if (!detected) {
      throw new Error('请扫描或输入有效的18位微信付款码（10-15开头）或16-24位支付宝付款码（25-30开头）');
    }
    if (detected !== channel) {
      throw new Error(
        `检测到当前扫描的是${detected === 'WECHAT' ? '微信' : '支付宝'}付款码，请切换对应结算方式后重试`
      );
    }
  }

  const normalizedPayload: CreateOrderPayload = {
    ...input.orderPayload,
    payChannel: channel,
    operatorName: input.orderPayload?.operatorName || input.operatorName || '扫码收银台',
  };

  const preview = await previewOrderCalculation(input.memberId, normalizedPayload);
  const payableAmount = Number(preview.payableAmount || 0);

  // 若抵扣定金或积分后应收净额为 0，直接核销成单无需外部扫码
  if (payableAmount <= 0) {
    const zeroSettled = await executeOrderSettlement(input.memberId, normalizedPayload);
    return {
      status: 'PAID',
      payOrderNo: '',
      payChannel: channel,
      payMode,
      amount: 0,
      gatewayMode: 'ZERO_PAYABLE',
      ...zeroSettled,
    };
  }

  const gwKey = channel === 'WECHAT' ? 'WECHAT_PAY' : 'ALIPAY';
  const gw = await getGatewayRuntimeConfig(gwKey);
  const isLive = gw.isEnabled && gw.mode !== 'SIMULATED';
  const gatewayMode = isLive ? gw.mode : 'SIMULATED';
  const payOrderNo = generateBizNo('PAY');
  const itemSummary =
    preview.resolvedItems
      .map((i: any) => `${i.displayName || i.product?.name || '品项'}x${i.quantity}`)
      .join('、')
      .slice(0, 80) || '会所消费结算';
  const subject = `澜庭私密会所-${itemSummary}`;

  let qrContent = '';
  let qrDataUrl = '';
  let staticQrUrl = '';
  let directTradeNo = '';
  let paidImmediately = false;

  if (isLive && channel === 'WECHAT') {
    if (payMode === 'AUTH_CODE') {
      throw new Error('微信支付 v3 商户接口暂不支持直接核销付款码，请使用「主扫收款码」让贵宾微信扫码支付');
    }
    const bodyObj = {
      appid: String(gw.config.appId),
      mchid: String(gw.config.mchId),
      description: subject,
      out_trade_no: payOrderNo,
      notify_url: String(gw.config.notifyUrl),
      amount: {
        total: Math.round(payableAmount * 100),
        currency: 'CNY',
      },
    };
    const bodyStr = JSON.stringify(bodyObj);
    const reqPath = '/v3/pay/transactions/native';
    const authHeader = buildWechatV3AuthHeader(
      'POST',
      reqPath,
      bodyStr,
      String(gw.config.mchId),
      String(gw.config.certSerialNo),
      String(gw.config.privateKeyPem)
    );
    const resp = await fetch(`https://api.mch.weixin.qq.com${reqPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: authHeader,
      },
      body: bodyStr,
    });
    const data = (await resp.json()) as any;
    if (!resp.ok || !data?.code_url) {
      throw new Error(`微信支付下单失败：${data?.message || data?.code || '请核对微信商户配置'}`);
    }
    qrContent = String(data.code_url);
    qrDataUrl = await QRCode.toDataURL(qrContent, { margin: 2, width: 260 });
  } else if (isLive && channel === 'ALIPAY') {
    if (payMode === 'AUTH_CODE') {
      const aliPayRes = await callAlipayApi(
        gw.config,
        'alipay.trade.pay',
        {
          out_trade_no: payOrderNo,
          scene: 'bar_code',
          auth_code: authCode,
          subject,
          total_amount: payableAmount.toFixed(2),
          timeout_express: '5m',
        },
        String(gw.config.notifyUrl || '')
      );
      if (aliPayRes.code === '10000') {
        paidImmediately = true;
        directTradeNo = String(aliPayRes.trade_no || '');
        qrContent = `ALIPAY_AUTHCODE:${authCode.slice(0, 6)}****`;
      } else if (aliPayRes.code === '10003') {
        // 10003 等待用户输入密码
        qrContent = `ALIPAY_AUTHCODE_PENDING:${payOrderNo}`;
      } else {
        throw new Error(`支付宝当面付扣款失败：${aliPayRes.sub_msg || aliPayRes.msg || aliPayRes.code}`);
      }
    } else {
      const preRes = await callAlipayApi(
        gw.config,
        'alipay.trade.precreate',
        {
          out_trade_no: payOrderNo,
          subject,
          total_amount: payableAmount.toFixed(2),
          timeout_express: '10m',
        },
        String(gw.config.notifyUrl || '')
      );
      if (preRes.code !== '10000' || !preRes.qr_code) {
        throw new Error(`支付宝预下单失败：${preRes.sub_msg || preRes.msg || preRes.code}`);
      }
      qrContent = String(preRes.qr_code);
      qrDataUrl = await QRCode.toDataURL(qrContent, { margin: 2, width: 260 });
    }
  } else {
    // 门店静态收款码 / 本地模拟收银台模式
    staticQrUrl = String(gw.config.staticQrUrl || '').trim();
    if (payMode === 'AUTH_CODE') {
      paidImmediately = true;
      directTradeNo = `SIM_${channel}_${authCode.slice(-6)}`;
      qrContent = `SIM_AUTHCODE:${authCode.slice(0, 4)}****${authCode.slice(-4)}`;
    } else {
      qrContent = `PAY://CLUBHARMONY/${channel}/${payOrderNo}/${payableAmount.toFixed(2)}`;
      qrDataUrl = staticQrUrl || (await QRCode.toDataURL(qrContent, { margin: 2, width: 260 }));
    }
  }

  await db.run(
    `INSERT INTO payment_orders (
      pay_order_no, member_id, pay_channel, pay_mode, amount, qr_content,
      gateway_mode, trade_no, order_payload, status, operator_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      payOrderNo,
      input.memberId,
      channel,
      payMode,
      payableAmount,
      qrContent,
      gatewayMode,
      directTradeNo,
      JSON.stringify(normalizedPayload),
      normalizedPayload.operatorName || '扫码收银台',
    ]
  );

  if (paidImmediately) {
    return finalizePaymentOrderAtomic(payOrderNo, directTradeNo);
  }

  return {
    status: 'PENDING_SCAN',
    payOrderNo,
    payChannel: channel,
    payMode,
    amount: payableAmount,
    gatewayMode,
    isLiveGateway: isLive,
    usingStaticQr: Boolean(staticQrUrl),
    confirmRequired: !isLive,
    qrContent,
    qrDataUrl,
    subject,
    memberName: preview.member.name,
  };
}

/**
 * 查询扫码支付单状态（若处于实盘 Alipay/WeChatPay 且仍未回调，主动向微信/支付宝查单兜底）
 */
export async function getScanPayOrderStatus(payOrderNo: string) {
  const row = await db.get<any>('SELECT * FROM payment_orders WHERE pay_order_no = ?', [payOrderNo]);
  if (!row) throw new Error('支付单不存在');

  if (row.status === 'PAID') {
    const order = row.order_id ? await db.get('SELECT * FROM orders WHERE id = ?', [row.order_id]) : null;
    return {
      status: 'PAID',
      payOrderNo: row.pay_order_no,
      payChannel: row.pay_channel,
      amount: row.amount,
      gatewayMode: row.gateway_mode,
      tradeNo: row.trade_no,
      order,
    };
  }

  if (row.status === 'PENDING' && row.gateway_mode !== 'SIMULATED') {
    if (row.pay_channel === 'ALIPAY') {
      const gw = await getGatewayRuntimeConfig('ALIPAY');
      if (gw.isEnabled && gw.mode !== 'SIMULATED') {
        try {
          const qRes = await callAlipayApi(gw.config, 'alipay.trade.query', {
            out_trade_no: row.pay_order_no,
          });
          if (qRes.code === '10000' && ['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(String(qRes.trade_status))) {
            return finalizePaymentOrderAtomic(row.pay_order_no, String(qRes.trade_no || ''));
          }
        } catch {
          // 查单网络抖动不打断轮询
        }
      }
    } else if (row.pay_channel === 'WECHAT') {
      const gw = await getGatewayRuntimeConfig('WECHAT_PAY');
      if (gw.isEnabled && gw.mode !== 'SIMULATED') {
        try {
          const reqPath = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(
            row.pay_order_no
          )}?mchid=${encodeURIComponent(String(gw.config.mchId))}`;
          const authHeader = buildWechatV3AuthHeader(
            'GET',
            reqPath,
            '',
            String(gw.config.mchId),
            String(gw.config.certSerialNo),
            String(gw.config.privateKeyPem)
          );
          const resp = await fetch(`https://api.mch.weixin.qq.com${reqPath}`, {
            headers: { Accept: 'application/json', Authorization: authHeader },
          });
          const data = (await resp.json()) as any;
          if (resp.ok && data?.trade_state === 'SUCCESS') {
            return finalizePaymentOrderAtomic(row.pay_order_no, String(data.transaction_id || ''));
          }
        } catch {
          // 查单网络抖动不打断轮询
        }
      }
    }
  }

  return {
    status: row.status,
    payOrderNo: row.pay_order_no,
    payChannel: row.pay_channel,
    amount: row.amount,
    gatewayMode: row.gateway_mode,
  };
}

/**
 * 门店静态收款码 / 模拟模式下：收银员核对客人付款到账后确认入账
 */
export async function confirmManualScanPayOrder(payOrderNo: string, operatorName?: string) {
  const row = await db.get<any>('SELECT * FROM payment_orders WHERE pay_order_no = ?', [payOrderNo]);
  if (!row) throw new Error('支付单不存在');
  if (row.gateway_mode !== 'SIMULATED') {
    throw new Error('当前支付单已启用正式商户实盘网关，请等待微信/支付宝付款成功回调自动入账');
  }
  return finalizePaymentOrderAtomic(
    payOrderNo,
    `MANUAL_${row.pay_channel}_${operatorName || row.operator_name || 'STAFF'}`
  );
}

export async function cancelScanPayOrder(payOrderNo: string) {
  await db.run("UPDATE payment_orders SET status = 'CANCELLED' WHERE pay_order_no = ? AND status = 'PENDING'", [
    payOrderNo,
  ]);
  return { success: true };
}

/**
 * 微信支付 v3 异步结果通知处理（AES-256-GCM 解密 + 幂等入账）
 */
export async function handleWechatPayNotify(body: any) {
  const gw = await getGatewayRuntimeConfig('WECHAT_PAY');
  if (!gw.isEnabled || gw.mode === 'SIMULATED') {
    throw new Error('微信支付未启用实盘通道');
  }
  const decrypted = decryptWechatV3Resource(body?.resource, String(gw.config.apiV3Key || ''));
  const outTradeNo = String(decrypted.out_trade_no || '').trim();
  if (!outTradeNo) throw new Error('通知缺少商户订单号 out_trade_no');
  if (decrypted.trade_state === 'SUCCESS') {
    await finalizePaymentOrderAtomic(outTradeNo, String(decrypted.transaction_id || ''));
  }
  return { code: 'SUCCESS', message: '成功' };
}

/**
 * 支付宝开放平台异步结果通知处理（RSA2 验签 + 幂等入账）
 */
export async function handleAlipayNotify(params: Record<string, any>) {
  const gw = await getGatewayRuntimeConfig('ALIPAY');
  if (!gw.isEnabled || gw.mode === 'SIMULATED') {
    throw new Error('支付宝通道未启用实盘模式');
  }
  const verified = verifyAlipayRsa2(
    params,
    String(params.sign || ''),
    String(gw.config.alipayPublicKey || '')
  );
  if (!verified) {
    throw new Error('支付宝异步回调 RSA2 验签失败');
  }
  const outTradeNo = String(params.out_trade_no || '').trim();
  const tradeStatus = String(params.trade_status || '');
  if (outTradeNo && (tradeStatus === 'TRADE_SUCCESS' || tradeStatus === 'TRADE_FINISHED')) {
    await finalizePaymentOrderAtomic(outTradeNo, String(params.trade_no || ''));
  }
  return 'success';
}
