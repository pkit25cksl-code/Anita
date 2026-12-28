// The whole back end: public page, admin login, content saving, photo uploads, enquiries.
// ponytail: a few JSON files, kept by store.js. Move to a database if enquiries ever run into the thousands.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { render } from './page.js'
import { Bad, onVercel, ready, read, write, update, savePhoto, photo } from './store.js'

const SEED = JSON.parse(fs.readFileSync(new URL('./seed.json', import.meta.url), 'utf8'))
const ADMIN_PAGE = fs.readFileSync(new URL('./admin.html', import.meta.url))
const SITE_URL = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL)

// Visitors get the content from memory, read again after a minute because Vercel may run several copies of this server.
let content = SEED, freshUntil = 0
const publicContent = async () => {
  if (Date.now() > freshUntil) try { content = await read('content.json', SEED); freshUntil = Date.now() + 6e4 } catch (e) { console.error(e) } // storage down: show the last version we had
  return content
}
const publish = async next => { await write('content.json', next); content = next; freshUntil = Date.now() + 6e4; return { ok: true } }

// Saved content must have exactly the shape of seed.json. Unknown keys are dropped.
const WORDS = { items: 'item', image: 'photo', numbers: 'number', covers: 'cover', paragraphs: 'paragraph', topics: 'topic', src: '' }
export function conform(t, v, where = '') {
  const fail = m => { throw new Bad(`${where.trim() || 'Content'}: ${m}`) }
  const name = k => `${where} ${WORDS[k] ?? k}`
  if (Array.isArray(t)) {
    if (!Array.isArray(v) || v.length > 200) fail('this list is missing or too long')
    return v.map((x, i) => conform(t[0], x, `${where} ${i + 1}`))
  }
  if (t && typeof t === 'object') {
    if (!v || typeof v !== 'object') fail('this part is missing')
    return Object.fromEntries(Object.keys(t).map(k => [k, conform(t[k], v[k], name(k))]))
  }
  if (typeof v !== typeof t) fail('this is missing')
  if (typeof v === 'number' && !(v >= 0 && v <= 20000)) fail('this number is out of range')
  if (typeof v === 'string') {
    if (v.length > 5000) fail('this text is too long')
    if (/^#[0-9a-f]{6}$/i.test(t) && !/^#[0-9a-f]{6}$/i.test(v)) fail('choose a colour')
    if (t.startsWith('/img/') && !/^\/(img|uploads)\/\w[\w.-]*$/.test(v)) fail('add a photo')
    if (t.startsWith('https://') && v && !/^https:\/\/[^\s"'<>]+$/.test(v)) fail('the link must start with https://')
  }
  return v
}

// Password and sessions
const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex')
const setPassword = async pw => {
  if (typeof pw !== 'string' || pw.length < 10 || pw.length > 200) throw new Bad('Use a password of at least 10 characters.')
  const salt = crypto.randomBytes(16).toString('hex')
  await write('password.json', { salt, hash: scrypt(pw, salt) })
}
// ADMIN_PASSWORD opens the admin on a host until another password is chosen there
const first = process.env.ADMIN_PASSWORD?.length >= 10 ? { salt: 'first', hash: scrypt(process.env.ADMIN_PASSWORD, 'first') } : undefined
const password = () => read('password.json', first)
const passwordOk = async pw => {
  const p = await password()
  return !!p && typeof pw === 'string' && pw.length <= 200 && crypto.timingSafeEqual(Buffer.from(scrypt(pw, p.salt)), Buffer.from(p.hash))
}

// A login is a signed cookie, so every copy of the server accepts it. Changing the password or logging out ends all of them.
const WEEK = 7 * 864e5
const sign = async until => {
  const [p, round] = await Promise.all([password(), read('session.json', '')])
  return p && crypto.createHmac('sha256', p.hash + round).update(until).digest('base64url')
}
const loggedIn = async req => {
  const [, until, mark] = /(?:^|; )sid=(\d+)\.([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '') || []
  if (!(until > Date.now())) return false
  const real = await sign(until)
  return !!real && crypto.timingSafeEqual(Buffer.from(mark), Buffer.from(real))
}
const cookie = (req, res, value, age) => res.setHeader('Set-Cookie', `sid=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`)
const startSession = async (req, res) => { const until = String(Date.now() + WEEK); cookie(req, res, `${until}.${await sign(until)}`, WEEK / 1000) }

// The first password can only be chosen on the computer that runs the site, never through a public address.
const onThisComputer = req => !onVercel && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')
  && !['x-forwarded-for', 'x-real-ip', 'forwarded', 'via'].some(h => h in req.headers)

const hits = new Map()
const limit = (req, what, max, minutes) => {
  // Vercel, or TRUST_PROXY=1 when a host's proxy sits in front, otherwise every visitor would share one address
  const ip = onVercel || process.env.TRUST_PROXY ? (req.headers['x-forwarded-for'] || '').split(',').pop().trim() : req.socket.remoteAddress
  const key = what + ip, now = Date.now(), recent = (hits.get(key) || []).filter(t => now - t < minutes * 6e4)
  hits.set(key, [...recent, now])
  if (recent.length >= max) throw new Bad(`Too many tries. Please wait ${minutes} minutes.`, 429)
}
setInterval(() => {
  for (const [k, v] of hits) if (Date.now() - v.at(-1) > 36e5) hits.delete(k)
}, 6e5).unref()

const body = async (req, max) => {
  const parts = []; let size = 0
  for await (const c of req) { if ((size += c.length) > max) throw new Bad('That file is too large.', 413); parts.push(c) }
  return Buffer.concat(parts)
}
const json = async (req, max = 2e6) => {
  try { return JSON.parse(await body(req, max)) || {} } catch (e) { throw e instanceof Bad ? e : new Bad('Could not read that request.') }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const send = (req, res, status, type, data) => {
  res.statusCode = status
  res.setHeader('Content-Type', type)
  if (/text|json|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { data = zlib.gzipSync(data); res.setHeader('Content-Encoding', 'gzip'); res.setHeader('Vary', 'Accept-Encoding') }
  res.end(req.method === 'HEAD' ? undefined : data)
}
const reply = (req, res, data, status = 200) => { res.setHeader('Cache-Control', 'no-store'); send(req, res, status, 'application/json', JSON.stringify(data)) }
const serve = (req, res, file, cache) => {
  const s = fs.statSync(file, { throwIfNoEntry: false })
  if (!s?.isFile()) throw new Bad('Not found', 404)
  const tag = `"${s.size}-${Math.round(s.mtimeMs)}"`
  res.setHeader('ETag', tag); res.setHeader('Cache-Control', cache)
  if (req.headers['if-none-match'] === tag) { res.statusCode = 304; return res.end() }
  send(req, res, 200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file))
}

const clip = (v, max) => String(v ?? '').trim().slice(0, max)
const admin = {
  'GET /api/state': async () => {
    const [now, enquiries, prev] = await Promise.all([read('content.json', SEED), read('enquiries.json', []), read('content.prev.json')])
    return { content: now, seed: SEED, enquiries, canUndo: !!prev }
  },
  'PUT /api/content': async req => {
    const next = conform(SEED, await json(req))
    await write('content.prev.json', await read('content.json', SEED))
    return publish(next)
  },
  'POST /api/undo': async () => {
    const [prev, now] = await Promise.all([read('content.prev.json'), read('content.json', SEED)])
    if (!prev) throw new Bad('There is nothing to undo.')
    await write('content.prev.json', now)
    return publish(prev)
  },
  'POST /api/upload': async req => {
    const b = await body(req, 4.4e6) // Vercel refuses anything over 4.5 MB
    const ext = b.subarray(0, 3).toString('hex') === 'ffd8ff' ? '.jpg' : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? '.png'
      : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? '.webp' : null
    if (!ext) throw new Bad('Please use a JPG, PNG or WebP photo.')
    const name = crypto.randomBytes(12).toString('hex') + ext
    await savePhoto(name, b)
    return { src: '/uploads/' + name }
  },
  'POST /api/enquiry-done': async req => {
    const { id, done } = await json(req)
    await update('enquiries.json', [], all => all.map(x => x.id === id ? { ...x, done: !!done } : x)); return { ok: true }
  },
  'POST /api/enquiry-delete': async req => {
    const { id } = await json(req)
    await update('enquiries.json', [], all => all.filter(x => x.id !== id)); return { ok: true }
  },
  'POST /api/password': async (req, res) => {
    limit(req, 'login', 10, 15)
    const { current, next } = await json(req)
    if (!await passwordOk(current)) throw new Bad('The current password is not right.', 403)
    await setPassword(next); await startSession(req, res); return { ok: true }
  }
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, route = `${req.method} ${p}`
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")

  if (req.method === 'GET' || req.method === 'HEAD') {
    if (p === '/') { res.setHeader('Cache-Control', 'no-cache'); return send(req, res, 200, TYPES['.html'], render(await publicContent(), { sent: url.searchParams.has('sent'), origin: SITE_URL })) }
    if (p === '/admin') { res.setHeader('Cache-Control', 'no-cache'); return send(req, res, 200, TYPES['.html'], ADMIN_PAGE) }
    if (p === '/robots.txt') return send(req, res, 200, 'text/plain', 'User-agent: *\nDisallow: /admin\n')
    if (p === '/api/me') return reply(req, res, { in: await loggedIn(req), hasPassword: !!await password(), canSetUp: onThisComputer(req) })
    const f = /^\/(img\/|uploads\/)?(\w[\w.-]*)$/.exec(p)
    if (f?.[1] === 'uploads/') {
      const data = await photo(f[2]); if (!data) throw new Bad('Not found', 404)
      res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable') // names are never reused
      return send(req, res, 200, TYPES[path.extname(f[2])] || 'application/octet-stream', data)
    }
    if (f) return serve(req, res, path.join(import.meta.dirname, 'public', f[1] || '', f[2]), f[1] ? 'public, max-age=86400' : 'no-cache')
  } else {
    // Another website must not be able to post here with a visitor's or Anita's browser
    const from = req.headers.origin
    if (from && (!URL.canParse(from) || new URL(from).host !== req.headers.host)) throw new Bad('Not allowed', 403)
  }

  if (route === 'POST /api/enquiry') {
    limit(req, 'enquiry', 5, 10)
    const d = Object.fromEntries(new URLSearchParams((await body(req, 2e4)).toString()))
    const e = { id: crypto.randomUUID(), at: new Date().toISOString(), name: clip(d.name, 100), contact: clip(d.contact, 120), topic: clip(d.topic, 80), date: /^\d{4}-\d\d-\d\d$/.test(d.date) ? d.date : '', message: clip(d.message, 3000), done: false }
    if (!e.name || !e.contact) throw new Bad('Please add your name and a phone number or email.')
    if (!ready) throw new Bad('This form is not ready yet. Please use WhatsApp, phone or email instead.', 503)
    if (!d.website) await update('enquiries.json', [], all => [e, ...all]) // "website" is a hidden trap that only spam robots fill in
    if ((req.headers.accept || '').includes('json')) return reply(req, res, { ok: true })
    res.statusCode = 303; res.setHeader('Location', '/?sent=1#contact'); return res.end()
  }
  if (route === 'POST /api/setup') {
    if (!onThisComputer(req) || await password()) throw new Bad('Not allowed', 403)
    await setPassword((await json(req)).password); await startSession(req, res); return reply(req, res, { ok: true })
  }
  if (route === 'POST /api/login') {
    limit(req, 'login', 10, 15)
    if (!await passwordOk((await json(req)).password)) throw new Bad('That password is not right.', 403)
    await startSession(req, res); return reply(req, res, { ok: true })
  }
  if (route === 'POST /api/logout') {
    if (ready && await loggedIn(req)) await write('session.json', crypto.randomBytes(16).toString('hex'))
    cookie(req, res, '', 0); return reply(req, res, { ok: true })
  }

  if (!Object.hasOwn(admin, route)) throw new Bad('Not found', 404)
  if (!await loggedIn(req)) throw new Bad('Please log in again.', 401)
  reply(req, res, await admin[route](req, res))
}

// Vercel calls this function for each request. On a computer the server below does.
export default function app(req, res) {
  return handle(req, res).catch(e => {
    if (!(e instanceof Bad)) console.error(e)
    if (res.headersSent) return res.end()
    if (e.status === 413) res.setHeader('Connection', 'close')
    const msg = e instanceof Bad ? e.message : 'Something went wrong. Please try again.'
    if (req.url.startsWith('/api/')) return reply(req, res, { error: msg }, e.status || 500)
    send(req, res, e.status || 500, 'text/html; charset=utf-8', `<!doctype html><meta name=viewport content="width=device-width"><title>${msg}</title><body style="font:20px/1.5 system-ui;padding:15vh 8vw;background:#4a0911;color:#fbf4ea"><p>${msg}</p><a href="/" style="color:#f1d08a">Go to the home page</a>`)
  })
}
export const server = http.createServer(app)

if (process.argv[1] === import.meta.filename) {
  const port = process.env.PORT || 8080, host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
  server.listen(port, host, () => console.log(`Website: http://localhost:${port}\nAdmin:   http://localhost:${port}/admin`))
}
