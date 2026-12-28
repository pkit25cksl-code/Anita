import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'anita-'))
const { server } = await import('./server.js')
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`
let cookie = ''
const call = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { cookie, ...o.headers } })
const post = (p, v, o = {}) => call(p, { method: 'POST', body: JSON.stringify(v), ...o })
const PW = 'only-for-this-test'
test.after(() => { server.close(); fs.rmSync(process.env.DATA_DIR, { recursive: true }) })

test('everything private is closed before login', async () => {
  for (const [m, p] of [['GET', '/api/state'], ['PUT', '/api/content'], ['POST', '/api/undo'], ['POST', '/api/upload'], ['POST', '/api/enquiry-done'], ['POST', '/api/enquiry-delete'], ['POST', '/api/password']])
    assert.equal((await call(p, { method: m, body: m === 'GET' ? undefined : '{}' })).status, 401, p)
  for (const p of ['/data/password.json', '/server.js', '/..%2fserver.js', '/uploads/..%2fpassword.json', '/img/../../server.js']) assert.equal((await call(p)).status, 404, p)
})
test('the first password cannot be set through a public address, or twice', async () => {
  assert.equal((await post('/api/setup', { password: PW }, { headers: { 'x-forwarded-for': '1.2.3.4' } })).status, 403)
  assert.equal((await post('/api/setup', { password: 'short' })).status, 400)
  const r = await post('/api/setup', { password: PW }); assert.equal(r.status, 200)
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  cookie = r.headers.get('set-cookie').split(';')[0]
  assert.equal((await post('/api/setup', { password: PW })).status, 403)
})
test('an edit shows on the site, is escaped, and can be undone', async () => {
  const { content } = await (await call('/api/state')).json()
  content.introduction.lead = 'New words <script>alert(1)</script>'; content.extra = 'dropped'
  assert.equal((await call('/api/content', { method: 'PUT', body: JSON.stringify(content) })).status, 200)
  const html = await (await call('/')).text()
  assert.ok(html.includes('New words &#60;script&#62;') && !html.includes('<script>alert'))
  assert.equal((await (await call('/api/state')).json()).content.extra, undefined)
  await post('/api/undo', {}); assert.ok(!(await (await call('/')).text()).includes('New words'))
})
test('broken content is refused and the site keeps working', async () => {
  const state = async () => (await (await call('/api/state')).json()).content
  for (const spoil of [c => { delete c.hero }, c => { c.looks.items[0].wall = 'red;}' }, c => { c.looks.items[0].image.src = 'https://x.test/a.png' }, c => { c.contact.instagram = 'javascript:alert(1)' }, c => { c.about.paragraphs = 'x' }]) {
    const c = await state(); spoil(c); const r = await call('/api/content', { method: 'PUT', body: JSON.stringify(c) })
    assert.equal(r.status, 400); assert.ok((await r.json()).error)
  }
  const c = await state(); c.looks.items = []; c.hero.covers = []; c.hero.numbers = []
  assert.equal((await call('/api/content', { method: 'PUT', body: JSON.stringify(c) })).status, 200)
  assert.equal((await call('/')).status, 200); await post('/api/undo', {})
})
test('uploads accept photos only', async () => {
  assert.equal((await call('/api/upload', { method: 'POST', body: '<svg onload=alert(1)>' })).status, 400)
  const { src } = await (await call('/api/upload', { method: 'POST', body: fs.readFileSync('public/img/coin0.webp') })).json()
  const r = await call(src); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/webp')
})
test('enquiries arrive, spam and other websites do not', async () => {
  const form = v => ({ method: 'POST', body: new URLSearchParams(v), headers: { accept: 'application/json' } })
  assert.equal((await call('/api/enquiry', form({ name: 'A' }))).status, 400)
  assert.equal((await call('/api/enquiry', form({ name: 'Bot', contact: 'x', website: 'spam' }))).status, 200)
  assert.equal((await call('/api/enquiry', form({ name: 'Test', contact: 'a@example.com', date: 'bad', message: 'Hello' }))).status, 200)
  assert.equal((await call('/api/enquiry', { ...form({ name: 'E', contact: 'x' }), headers: { origin: 'https://evil.test' } })).status, 403)
  const { enquiries } = await (await call('/api/state')).json()
  assert.deepEqual(enquiries.map(e => [e.name, e.date]), [['Test', '']])
  await post('/api/enquiry-done', { id: enquiries[0].id, done: true }); assert.equal((await (await call('/api/state')).json()).enquiries[0].done, true)
  await post('/api/enquiry-delete', { id: enquiries[0].id }); assert.equal((await (await call('/api/state')).json()).enquiries.length, 0)
})
test('login works, logout ends it, guessing is slowed down', async () => {
  await post('/api/logout', {}); assert.equal((await call('/api/state')).status, 401)
  const seen = []; for (let i = 0; i < 12; i++) seen.push((await post('/api/login', { password: 'wrong-password' })).status)
  assert.equal(seen[0], 403); assert.equal(seen.at(-1), 429)
})
