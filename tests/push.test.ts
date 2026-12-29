import { createECDH, randomBytes } from 'node:crypto'
import { expect, test, vi } from 'vitest'
import { generateVAPIDKeys } from 'web-push'
import { send } from '../server/push.js'

test('the real sender encrypts, signs and gets as far as the network', async () => {
  const keys = generateVAPIDKeys()
  process.env.VAPID_PUBLIC_KEY = keys.publicKey
  process.env.VAPID_PRIVATE_KEY = keys.privateKey
  const ecdh = createECDH('prime256v1')
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const outcome = await send({
    endpoint: 'https://127.0.0.1:1/x',
    keys: { p256dh: ecdh.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') },
  }, { title: 'Hi', body: '', url: '/' })
  expect(outcome).toBe('failed')
  expect(log.mock.calls[0]!.join(' ')).toContain('ECONNREFUSED')
})
