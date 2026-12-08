import { Injectable } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt) as (
  password: string, salt: Buffer, length: number, options: Parameters<typeof scrypt>[3],
) => Promise<Buffer>;
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const keyLength = 64;
const saltLength = 16;

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(saltLength);
    const key = await deriveKey(password, salt, keyLength, options);
    return [salt.toString('hex'), key.toString('hex')].join(':');
  }

  async verify(password: string, hash?: string): Promise<boolean> {
    const [saltHex, keyHex] = hash?.split(':') ?? [];
    const salt = saltHex ? Buffer.from(saltHex, 'hex') : Buffer.alloc(saltLength);
    const expected = keyHex ? Buffer.from(keyHex, 'hex') : Buffer.alloc(keyLength);
    const key = await deriveKey(password, salt, keyLength, options);
    return expected.length === key.length && timingSafeEqual(expected, key) && hash !== undefined;
  }
}
