// The whole back end: public page, admin login, content saving, photo uploads, enquiries.
// ponytail: JSON files and in-memory sessions, one process. Move to a database if two servers ever run at once.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { render } from './page.js'

const DIR = import.meta.dirname
const DATA = process.env.DATA_DIR || path.join(DIR, 'data')
const UPLOADS = path.join(DATA, 'uploads')
fs.mkdirSync(UPLOADS, { recursive: true })

const SEED = JSON.parse(fs.readFileSync(path.join(DIR, 'seed.json'), 'utf8'))
const at = n => path.join(DATA, n)
const read = (n, fallback) => fs.existsSync(at(n)) ? JSON.parse(fs.readFileSync(at(n), 'utf8')) : fallback
const write = (n, v) => { // write beside, then rename, so a crash can never leave half a file
  fs.writeFileSync(at(n + '.tmp'), JSON.stringify(v, null, 1), { mode: 0o600 })
  fs.renameSync(at(n + '.tmp'), at(n))
}
let content = read('content.json', SEED)

class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status } }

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
const setPassword = pw => {
  if (typeof pw !== 'string' || pw.length < 10 || pw.length > 200) throw new Bad('Use a password of at least 10 characters.')
  const salt = crypto.randomBytes(16).toString('hex')
  write('password.json', { salt, hash: scrypt(pw, salt) })
}
const passwordOk = pw => {
  const p = read('password.json')
  return !!p && typeof pw === 'string' && pw.length <= 200 && crypto.timingSafeEqual(Buffer.from(scrypt(pw, p.salt)), Buffer.from(p.hash))
}
if (process.env.ADMIN_PASSWORD && !fs.existsSync(at('password.json'))) setPassword(process.env.ADMIN_PASSWORD)

const WEEK = 7 * 864e5
const sessions = new Map()
const token = req => /(?:^|; )sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1]
const loggedIn = req => (sessions.get(token(req)) || 0) > Date.now()
const startSession = (req, res) => {
  const id = crypto.randomBytes(32).toString('base64url')
  sessions.set(id, Date.now() + WEEK)
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
  res.setHeader('Set-Cookie', `sid=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${WEEK / 1000}${secure}`)
}

// The first password can only be chosen on the computer that runs the site, never through a public address.
const onThisComputer = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')
  && !['x-forwarded-for', 'x-real-ip', 'forwarded', 'via'].some(h => h in req.headers)

const hits = new Map()
const limit = (req, what, max, minutes) => {
  // TRUST_PROXY=1 when a host's proxy sits in front, otherwise every visitor would share one address
  const ip = process.env.TRUST_PROXY ? (req.headers['x-forwarded-for'] || '').split(',').pop().trim() : req.socket.remoteAddress
  const key = what + ip, now = Date.now(), recent = (hits.get(key) || []).filter(t => now - t < minutes * 6e4)
  hits.set(key, [...recent, now])
  if (recent.length >= max) throw new Bad(`Too many tries. Please wait ${minutes} minutes.`, 429)
}
setInterval(() => {
  for (const [k, v] of hits) if (Date.now() - v.at(-1) > 36e5) hits.delete(k)
  for (const [k, v] of sessions) if (v < Date.now()) sessions.delete(k)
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
  'GET /api/state': () => ({ content, seed: SEED, enquiries: read('enquiries.json', []), canUndo: fs.existsSync(at('content.prev.json')) }),
  'PUT /api/content': async req => {
    const next = conform(SEED, await json(req))
    write('content.prev.json', content); write('content.json', next); content = next
    return { ok: true }
  },
  'POST /api/undo': () => {
    const prev = read('content.prev.json')
    if (!prev) throw new Bad('There is nothing to undo.')
    write('content.prev.json', content); write('content.json', prev); content = prev
    return { ok: true }
  },
  'POST /api/upload': async req => {
    const b = await body(req, 12e6)
    const ext = b.subarray(0, 3).toString('hex') === 'ffd8ff' ? '.jpg' : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? '.png'
      : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? '.webp' : null
    if (!ext) throw new Bad('Please use a JPG, PNG or WebP photo.')
    const name = crypto.randomBytes(12).toString('hex') + ext
    fs.writeFileSync(path.join(UPLOADS, name), b)
    return { src: '/uploads/' + name }
  },
  'POST /api/enquiry-done': async req => {
    const { id, done } = await json(req), all = read('enquiries.json', [])
    const e = all.find(x => x.id === id); if (!e) throw new Bad('Not found', 404)
    e.done = !!done; write('enquiries.json', all); return { ok: true }
  },
  'POST /api/enquiry-delete': async req => {
    const { id } = await json(req)
    write('enquiries.json', read('enquiries.json', []).filter(x => x.id !== id)); return { ok: true }
  },
  'POST /api/password': async (req, res) => {
    limit(req, 'login', 10, 15)
    const { current, next } = await json(req)
    if (!passwordOk(current)) throw new Bad('The current password is not right.', 403)
    setPassword(next); sessions.clear(); startSession(req, res); return { ok: true }
  }
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, route = `${req.method} ${p}`
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")

  if (req.method === 'GET' || req.method === 'HEAD') {
    if (p === '/') { res.setHeader('Cache-Control', 'no-cache'); return send(req, res, 200, TYPES['.html'], render(content, { sent: url.searchParams.has('sent'), origin: process.env.SITE_URL })) }
    if (p === '/admin') return serve(req, res, path.join(DIR, 'public/admin.html'), 'no-cache')
    if (p === '/robots.txt') return send(req, res, 200, 'text/plain', 'User-agent: *\nDisallow: /admin\n')
    if (p === '/api/me') return reply(req, res, { in: loggedIn(req), hasPassword: fs.existsSync(at('password.json')), canSetUp: onThisComputer(req) })
    const f = /^\/(img\/|uploads\/)?(\w[\w.-]*)$/.exec(p)
    if (f?.[1] === 'uploads/') return serve(req, res, path.join(UPLOADS, f[2]), 'public, max-age=31536000, immutable')
    if (f) return serve(req, res, path.join(DIR, 'public', f[1] || '', f[2]), f[1] ? 'public, max-age=86400' : 'no-cache')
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
    if (!d.website) write('enquiries.json', [e, ...read('enquiries.json', [])]) // "website" is a hidden trap that only spam robots fill in
    if ((req.headers.accept || '').includes('json')) return reply(req, res, { ok: true })
    res.statusCode = 303; res.setHeader('Location', '/?sent=1#contact'); return res.end()
  }
  if (route === 'POST /api/setup') {
    if (fs.existsSync(at('password.json')) || !onThisComputer(req)) throw new Bad('Not allowed', 403)
    setPassword((await json(req)).password); startSession(req, res); return reply(req, res, { ok: true })
  }
  if (route === 'POST /api/login') {
    limit(req, 'login', 10, 15)
    if (!passwordOk((await json(req)).password)) throw new Bad('That password is not right.', 403)
    startSession(req, res); return reply(req, res, { ok: true })
  }
  if (route === 'POST /api/logout') { sessions.delete(token(req)); return reply(req, res, { ok: true }) }

  if (!Object.hasOwn(admin, route)) throw new Bad('Not found', 404)
  if (!loggedIn(req)) throw new Bad('Please log in again.', 401)
  reply(req, res, await admin[route](req, res))
}

export const server = http.createServer((req, res) => handle(req, res).catch(e => {
  if (!(e instanceof Bad)) console.error(e)
  if (res.headersSent) return res.end()
  if (e.status === 413) res.setHeader('Connection', 'close')
  const msg = e instanceof Bad ? e.message : 'Something went wrong. Please try again.'
  if (req.url.startsWith('/api/')) return reply(req, res, { error: msg }, e.status || 500)
  send(req, res, e.status || 500, 'text/html; charset=utf-8', `<!doctype html><meta name=viewport content="width=device-width"><title>${msg}</title><body style="font:20px/1.5 system-ui;padding:15vh 8vw;background:#4a0911;color:#fbf4ea"><p>${msg}</p><a href="/" style="color:#f1d08a">Go to the home page</a>`)
}))

if (process.argv[1] === import.meta.filename) {
  const port = process.env.PORT || 8080, host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
  server.listen(port, host, () => console.log(`Website: http://localhost:${port}\nAdmin:   http://localhost:${port}/admin`))
}
