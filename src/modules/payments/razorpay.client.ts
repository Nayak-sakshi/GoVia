import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiException } from '../../common/exceptions/api.exception.js';
import type { Environment } from '../../config/env.validation.js';

interface OrderInput {
  receipt: string;
  amount: number;
  currency: string;
}

function providerError() {
  return new ApiException(502, 'PAYMENT_PROVIDER_ERROR', 'Unable to verify the Razorpay order');
}

export function verifiedOrder(value: unknown, input: OrderInput, invalid = providerError) {
  const order = value as Record<string, unknown> | null;
  if (!order || typeof order.id !== 'string' || !/^order_[a-zA-Z0-9]+$/.test(order.id)
    || order.receipt !== input.receipt || order.amount !== input.amount || order.currency !== input.currency) {
    throw invalid();
  }
  return { id: order.id, paid: order.status === 'paid' && order.amount_paid === input.amount && order.amount_due === 0 };
}

@Injectable()
export class RazorpayClient {
  constructor(private readonly config: ConfigService<Environment, true>) {}

  keyId() {
    const id = this.config.get('RAZORPAY_KEY_ID', { infer: true });
    if (!id) throw new ApiException(503, 'PAYMENT_PROVIDER_DISABLED', 'Razorpay Test Mode is not configured');
    return id;
  }

  private async request(path: string, body?: OrderInput): Promise<unknown> {
    const secret = this.config.get('RAZORPAY_KEY_SECRET', { infer: true });
    const credentials = Buffer.from(this.keyId() + ':' + secret).toString('base64');
    try {
      const response = await fetch('https://api.razorpay.com/v1/orders' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Basic ' + credentials, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (!response.ok) throw providerError();
      return await response.json();
    } catch {
      throw providerError();
    }
  }

  async findOrCreate(input: OrderInput) {
    const result = await this.request('?receipt=' + encodeURIComponent(input.receipt)) as { items?: unknown[] } | null;
    if (!Array.isArray(result?.items) || result.items.length > 1) throw providerError();
    const order = result.items.length ? result.items[0] : await this.request('', input);
    return verifiedOrder(order, input).id;
  }

  async isPaid(orderId: string, input: OrderInput) {
    const order = verifiedOrder(await this.request('/' + encodeURIComponent(orderId)), input);
    if (order.id !== orderId) throw providerError();
    return order.paid;
  }
}
