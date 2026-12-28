// The site as Vercel runs it: no disk, several copies at once, the real storage package talking to a pretend Blob service.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
Object.assign(process.env, { VERCEL: '1', BLOB_STORE_ID: 'store_test', VERCEL_OIDC_TOKEN: 'x.e30.x', ADMIN_PASSWORD: 'only-for-this-test', VERCEL_BLOB_RETRIES: '0' })

const files = new Map(), realFetch = fetch; let n = 0, down = false
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url)
  if (u.hostname === '127.0.0.1') return realFetch(url, o)
  if (down) return new Response('', { status: 500 })
  const h = new Headers(o.headers), access = u.hostname.includes('.private.')
  if (access) { const f = files.get(u.pathname.slice(1)); return f ? new Response(f.data, { headers: { etag: 'W/' + f.etag } }) : new Response('', { status: 404 }) }
  assert.equal(o.method, 'PUT'); assert.equal(h.get('x-vercel-blob-access'), 'private')
  const name = u.searchParams.get('pathname'), old = files.get(name), want = h.get('x-if-match')
  const no = code => Response.json({ error: { code, message: code } }, { status: 400 })
  const data = Buffer.from(await new Response(o.body).arrayBuffer())
  await new Promise(r => setTimeout(r, 5))
  if (want ? files.get(name)?.etag !== want : files.has(name) && h.get('x-allow-overwrite') !== '1') return no(want ? 'precondition_failed' : 'bad_request')
  files.set(name, { data, etag: `"${++n}"` }); return Response.json({ url: 'https://test.private.blob.vercel-storage.com/' + name, pathname: name, etag: `"${n}"` })
}
const disk = fs.writeFileSync; fs.writeFileSync = fs.mkdirSync = () => { throw Error('Vercel has no disk') }
const copies = await Promise.all(['a', 'b'].map(async c => { const s = http.createServer((await import('./server.js?' + c)).default); await new Promise(r => s.listen(0, '127.0.0.1', r)); return s }))
fs.writeFileSync = disk
const [A, B] = copies.map(s => `http://127.0.0.1:${s.address().port}`)
test.after(() => copies.forEach(s => s.close()))
let cookie = ''
const call = (p, o = {}) => fetch(p, { redirect: 'manual', ...o, headers: { cookie, ...o.headers } })
const post = (p, v) => call(p, { method: 'POST', body: JSON.stringify(v) })
const state = async s => (await call(s + '/api/state')).json()

test('the page opens with empty storage, and nobody can choose the password from outside', async () => {
  assert.equal((await call(A + '/')).status, 200); assert.equal((await call(A + '/admin')).status, 200)
  assert.deepEqual(await (await call(A + '/api/me')).json(), { in: false, hasPassword: true, canSetUp: false })
  assert.equal((await post(A + '/api/setup', { password: 'someone-else-here' })).status, 403)
})
test('a login on one copy works on the other, and a changed cookie does not', async () => {
  const r = await post(A + '/api/login', { password: 'only-for-this-test' }); assert.equal(r.status, 200)
  cookie = r.headers.get('set-cookie').split(';')[0]
  assert.equal((await call(B + '/api/state')).status, 200)
  const [until, mark] = cookie.slice(4).split('.')
  for (const bad of [`sid=${+until + 1}.${mark}`, `sid=${until}.${'A'.repeat(43)}`, 'sid=1.' + mark]) assert.equal((await fetch(B + '/api/state', { headers: { cookie: bad } })).status, 401)
})
test('an edit is saved for every copy and can be undone', async () => {
  const { content } = await state(A); content.introduction.lead = 'Edited on Vercel'
  assert.equal((await call(A + '/api/content', { method: 'PUT', body: JSON.stringify(content) })).status, 200)
  assert.ok((await (await call(A + '/')).text()).includes('Edited on Vercel')); assert.equal((await state(B)).content.introduction.lead, 'Edited on Vercel')
  await post(B + '/api/undo', {}); assert.notEqual((await state(A)).content.introduction.lead, 'Edited on Vercel')
})
test('a photo uploaded on one copy shows on the other', async () => {
  const data = fs.readFileSync('public/img/coin0.webp'), { src } = await (await call(A + '/api/upload', { method: 'POST', body: data })).json()
  const r = await call(B + src); assert.equal(r.headers.get('content-type'), 'image/webp'); assert.deepEqual(Buffer.from(await r.arrayBuffer()), data)
})
test('enquiries sent at the same moment are all kept', async () => {
  const send = (s, name) => call(s + '/api/enquiry', { method: 'POST', body: new URLSearchParams({ name, contact: 'x' }), headers: { accept: 'application/json', 'x-forwarded-for': name } })
  const all = await Promise.all([A, B, A, B].map((s, i) => send(s, '10.0.0.' + i))); assert.deepEqual(all.map(r => r.status), [200, 200, 200, 200])
  assert.equal((await state(A)).enquiries.length, 4)
})
test('storage trouble never hides the site or overwrites saved content', async () => {
  const before = files.get('content.json').etag; down = true
  assert.equal((await call(A + '/')).status, 200); assert.equal((await call(B + '/')).status, 200)
  assert.equal((await call(A + '/api/state')).status, 500)
  down = false; assert.equal(files.get('content.json').etag, before)
})
test('logging out, or a new password, ends the login on every copy', async () => {
  const old = cookie; await post(A + '/api/logout', {}); assert.equal((await call(B + '/api/state')).status, 401)
  cookie = (await post(B + '/api/login', { password: 'only-for-this-test' })).headers.get('set-cookie').split(';')[0]; assert.notEqual(cookie, old)
  assert.equal((await post(B + '/api/password', { current: 'only-for-this-test', next: 'a-different-one-now' })).status, 200)
  assert.equal((await call(A + '/api/state')).status, 401)
  assert.equal((await post(A + '/api/login', { password: 'only-for-this-test' })).status, 403); assert.equal((await post(A + '/api/login', { password: 'a-different-one-now' })).status, 200)
})
