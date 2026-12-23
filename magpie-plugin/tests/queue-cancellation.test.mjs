import { expect, test } from 'bun:test'
import { SessionQueue } from '../src/queue.mjs'

test('a canceled queued request exits promptly without running or releasing the active turn', async () => {
  const queue = new SessionQueue()
  let release, ran = false
  const gate = new Promise(resolve => { release = resolve })
  const first = queue.run('s', () => gate)
  const controller = new AbortController()
  const second = queue.run('s', async () => { ran = true }, controller.signal)
  controller.abort()
  const outcome = await Promise.race([second.then(() => 'ran', () => 'aborted'), Bun.sleep(40).then(() => 'waiting')])
  expect(outcome).toBe('aborted')
  expect(ran).toBe(false)
  release()
  await first
  await queue.run('s', async () => {})
  expect(ran).toBe(false)
})
