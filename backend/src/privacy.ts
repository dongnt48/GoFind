import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

// Keep an opaque browser capability separate from the public conversation IDs.
export function browserUser(request: Request, response: Response) {
  let token = request.cookies.gofind;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString('hex');
    response.cookie('gofind', token, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/api',
      maxAge: 30 * 86400000,
    });
  }
  return createHash('sha256').update(token).digest('hex');
}

export function maskPhone(phone: string) {
  const digits = phone
    .normalize('NFKC')
    .replace(/\D/g, '')
    .replace(/^84(?=\d{9,10}$)/, '0');
  return digits.length > 6 ? digits.slice(0, 3) + '****' + digits.slice(-3) : '****';
}

export function redact(input: string, options: { allowPhone?: boolean } = {}) {
  const text = input
    .normalize('NFKC')
    .replace(/\bsk-[\w-]{8,}/gi, '[khóa đã ẩn]')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/gu, '[email đã ẩn]');
  if (options.allowPhone) return text;
  return text.replace(/(?:\+?84|0)(?:[.\s()-]*\d){9,10}?(?!\d)/g, maskPhone);
}
