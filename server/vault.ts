import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'

export const hash = (value: string) => createHash('sha256').update(value).digest('hex')

// Derived from the VAPID key: rotating that key invalidates subscriptions anyway.
function secret() {
  const root = process.env.VAPID_PRIVATE_KEY
  if (!root) throw new Error('VAPID_PRIVATE_KEY is not set')
  return Buffer.from(hkdfSync('sha256', root, '', 'unneglect:devices', 32))
}

export function seal(value: unknown): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret(), iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

export function open<T>(sealed: string): T {
  const raw = Buffer.from(sealed, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', secret(), raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'))
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

/** 24 characters, ~118 bits, shown as xxxx-xxxx-xxxx-xxxx-xxxx-xxxx. */
export function newKey(): string {
  let out = ''
  while (out.length < 24) {
    for (const byte of randomBytes(32)) {
      if (byte < 248 && out.length < 24) out += ALPHABET[byte % 31] // 248 = 8 * 31, avoids bias
    }
  }
  return out
}

export const cleanKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '')
