import { expect, test } from 'bun:test'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('debug records do not contain assistant response text', async () => {
  const home = await mkdtemp(join(tmpdir(), 'magpie-debug-test-'))
  try {
    const script = `
      import { handleChatCompletions } from './src/openai.mjs'
      import { SessionStore } from './src/sessions.mjs'
      const client = { async *sendStream() { yield { text: 'SENSITIVE_FIXTURE', sessionName: 's' } } }
      const request = new Request('http://example.test/chat', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'test' }] }) })
      await handleChatCompletions(request, { client, sessions: new SessionStore() })
    `
    const child = Bun.spawn([process.execPath, '-e', script], { cwd: process.cwd(), env: { ...process.env, HOME: home, USERPROFILE: home, GE_DEBUG: '1' }, stdout: 'pipe', stderr: 'pipe' })
    expect(await child.exited).toBe(0)
    const dir = join(home, '.config', 'magpie', 'ge-debug')
    const files = await readdir(dir)
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) expect(await readFile(join(dir, file), 'utf8')).not.toContain('SENSITIVE_FIXTURE')
  } finally { await rm(home, { recursive: true, force: true }) }
})
