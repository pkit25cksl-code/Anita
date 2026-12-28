// The form is drawn from the content itself: every text, photo, colour and list on the site gets a field.
const app = document.getElementById('app'), toast = document.getElementById('toast')
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e }
let C, SEED, enquiries = [], canUndo, tab = 'enquiries', dirty = false, tt

const say = (msg, bad) => { toast.textContent = msg; toast.className = bad ? 'bad' : ''; clearTimeout(tt); tt = setTimeout(() => toast.textContent = '', bad ? 9000 : 4000) }
const api = async (path, method = 'GET', body) => {
  let r; try { r = await fetch('/api/' + path, { method, body: body instanceof Blob ? body : body && JSON.stringify(body) }) } catch { throw Error('No connection to the website. Please try again.') }
  const j = await r.json().catch(() => ({ error: 'The website did not answer properly. Please try again.' })); if (!r.ok) { if (r.status === 401) gate(); throw Error(j.error) } return j
}
const act = fn => async e => { e?.preventDefault?.(); const b = e?.submitter || e?.currentTarget; if (b) b.disabled = true; try { await fn(e) } catch (x) { say(x.message, true) } if (b) b.disabled = false }

const TABS = { hero: 'Cover', introduction: 'Introduction', bridal: 'Five colours', about: 'About me', skills: 'Skills', looks: 'Looks', skin: 'Skin preparation', experience: 'Experience', contact: 'Contact', site: 'Site name' }
const LABELS = { masthead: 'Big word', right: 'Place', quote: 'Quote', strong: 'Large italic text', credit: 'Credit', seconds: 'Seconds between covers', numbers: 'Numbers', covers: 'Changing covers', show: 'Show on the website', lead: 'Opening line', text: 'Text', bridge: 'Small line before the italic text', name: 'Name', wall: 'Wall', title: 'Title', paragraphs: 'Paragraphs', items: 'List', category: 'Group (used by the filter)', eye: 'Eyes', cheek: 'Cheeks', lip: 'Lips', featured: 'Also show in the five colours row', note: 'Small note', role: 'Role', place: 'Place', closing: 'Last line', signature: 'Signature', available: 'Available for', topics: 'Choices in the enquiry form', phone: 'Phone / WhatsApp', email: 'Email', instagram: 'Instagram link', address: 'Studio', value: 'Number or word', description: 'Description for Google', image: 'Photo' }
const label = (k, path) => k === 'name' && ['introduction', 'about', 'skin', 'contact'].includes(path) ? 'Small caption: which look is in the photo' : LABELS[k] || k
const isColour = t => /^#[0-9a-f]{6}$/i.test(t), touch = () => { dirty = true; const b = document.getElementById('save'); if (b) b.disabled = false }
addEventListener('beforeunload', e => { if (dirty) e.preventDefault() })

const blank = t => Array.isArray(t) ? [] : t && typeof t === 'object' ? Object.fromEntries(Object.keys(t).map(k => [k, blank(t[k])])) : typeof t === 'string' ? (isColour(t) ? t : '') : typeof t === 'boolean' ? false : t
const nameOf = x => typeof x === 'string' ? x : x.name || x.title || x.value || 'New'

function field(o, k, t, path) {
  const text = label(k, path)
  if (Array.isArray(t)) return list(o, k, t, text)
  if (t && typeof t === 'object') return 'src' in t ? photo(o, k, text) : h('fieldset', {}, h('legend', { textContent: text }), ...fields(o[k], t, k))
  if (typeof t === 'boolean') return h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: o[k], onchange: e => { o[k] = e.target.checked; touch() } }), text)
  const long = typeof t === 'string' && (t.length > 60 || t.includes('\n') || ['text', 'lead', 'strong', 'closing'].includes(k))
  const i = h(long ? 'textarea' : 'input', { value: o[k], ...(long ? {} : { type: typeof t === 'number' ? 'number' : isColour(t) ? 'color' : 'text' }) })
  i.oninput = () => { o[k] = typeof t === 'number' ? +i.value : i.value; touch() }
  return h('label', { className: 'f' }, isColour(t) && k === 'masthead' ? 'Big word colour' : text, i)
}
function fields(o, t, path) {
  const keys = Object.keys(t), colours = keys.filter(k => isColour(t[k]))
  return [...keys.filter(k => !colours.includes(k)).map(k => field(o, k, t[k], path)), colours.length ? h('div', { className: 'colours' }, ...colours.map(k => field(o, k, t[k], path))) : null]
}
function list(o, k, t, text) {
  const box = h('fieldset'), one = t[0], simple = typeof one === 'string'
  const draw = openAt => {
    const a = o[k], move = (i, d) => { [a[i], a[i + d]] = [a[i + d], a[i]]; touch(); draw(i + d) }
    box.replaceChildren(h('legend', { textContent: text }), ...a.map((x, i) => {
      const tools = h('div', { className: 'row' }, h('button', { type: 'button', textContent: 'Move up', disabled: !i, onclick: () => move(i, -1) }), h('button', { type: 'button', textContent: 'Move down', disabled: i === a.length - 1, onclick: () => move(i, 1) }), h('button', { type: 'button', textContent: 'Remove', onclick: () => { if (confirm(`Remove "${nameOf(x).slice(0, 60)}"?`)) { a.splice(i, 1); touch(); draw() } } }))
      const title = h('span', { textContent: nameOf(x) }), src = x.image?.src
      const d = h('details', { open: i === openAt }, h('summary', {}, src ? h('img', { src, alt: '', style: `background:${x.wall || '#ddd'}` }) : null, title, x.category ? h('em', { textContent: x.show ? x.category : 'Hidden' }) : null))
      const fill = () => { if (d.childElementCount > 1) return; d.append(h('div', {}, ...(simple ? [field(a, i, one)] : fields(x, one, k)), tools)); if (simple) d.querySelector('label').firstChild.data = 'Text' }
      d.oninput = () => title.textContent = nameOf(a[i])
      d.ontoggle = () => { if (d.open) fill() }; if (d.open) fill()
      return d
    }), h('button', { type: 'button', textContent: 'Add new', onclick: () => { const n = blank(one); if ('show' in Object(n)) n.show = true; a.push(n); touch(); draw(a.length - 1) } }))
  }
  draw(); return box
}

// Photos are made smaller here, before upload. Transparent ones are trimmed so the site can place them by the face.
async function prepare(file) {
  let bmp; try { bmp = await createImageBitmap(file) } catch { throw Error('This browser cannot open that photo. If it is an iPhone HEIC photo, use Safari or save it as JPG first.') }
  const draw = (sx, sy, sw, sh, w, hh) => { const c = h('canvas', { width: w, height: hh }); c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, sx, sy, sw, sh, 0, 0, w, hh); return c }
  const k0 = Math.min(1, 700 / Math.max(bmp.width, bmp.height)), w0 = Math.max(1, Math.round(bmp.width * k0)), h0 = Math.max(1, Math.round(bmp.height * k0))
  const px = draw(0, 0, bmp.width, bmp.height, w0, h0).getContext('2d').getImageData(0, 0, w0, h0).data, a = (x, y) => px[(y * w0 + x) * 4 + 3]
  let clear = 0, x0 = w0, x1 = 0, y0 = h0, y1 = 0, side = [0, 0]
  for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) if (a(x, y) < 40) clear++; else { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  for (let y = 0; y < h0; y++) { if (a(1, y) > 120) side[0]++; if (a(w0 - 2, y) > 120) side[1]++ }
  const cutout = clear > w0 * h0 * .05 && x1 > x0
  if (!cutout) { x0 = y0 = 0; x1 = w0 - 1; y1 = h0 - 1 }
  const sx = x0 / k0, sy = y0 / k0, sw = Math.min(bmp.width - sx, (x1 - x0 + 1) / k0), sh = Math.min(bmp.height - sy, (y1 - y0 + 1) / k0), k = Math.min(1, 1500 / Math.max(sw, sh))
  let c, b
  for (let size = k; !b || b.size > 4e6; size *= .85) { // Safari can only save cutouts as PNG, which may need another step down
    c = draw(sx, sy, sw, sh, Math.round(sw * size), Math.round(sh * size)); const blob = (type, q) => new Promise(r => c.toBlob(r, type, q))
    b = await blob('image/webp', .85); if (b.type !== 'image/webp') b = await blob(cutout ? 'image/png' : 'image/jpeg', .87)
  }
  return { blob: b, w: c.width, h: c.height, cutout, wide: cutout && Math.max(...side) > h0 * .06 }
}
function photo(o, k, text) {
  const box = h('fieldset'), im = o[k]
  const draw = () => {
    const ring = h('i'), place = () => { ring.style.cssText = `left:${im.x * 100}%;top:${im.y * 100}%;width:${im.cutout ? im.f * 100 : 12}%` }
    const pic = h('button', { type: 'button', className: 'pic', ariaLabel: 'Click the middle of the face', style: `background:${o.wall || '#cfc6be'}`, onclick: e => { const r = pic.getBoundingClientRect(); if (!e.clientX) return; im.x = +((e.clientX - r.left) / r.width).toFixed(3); im.y = +((e.clientY - r.top) / r.height).toFixed(3); place(); touch() } }, im.src ? h('img', { src: im.src, alt: '' }) : null, im.src ? ring : null)
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: act(async () => { if (!file.files[0]) return; say('Uploading the photo…'); const p = await prepare(file.files[0]), { src } = await api('upload', 'POST', p.blob); Object.assign(im, { src, w: p.w, h: p.h, cutout: p.cutout, wide: p.wide, x: .5, y: p.cutout ? .2 : .4, f: .35 }); touch(); draw(); say('Photo added. Click the middle of the face, then save.') }) })
    place()
    box.replaceChildren(h('legend', { textContent: text }), h('div', { className: 'photo' }, pic, h('div', {},
      h('button', { type: 'button', textContent: im.src ? 'Change photo' : 'Add photo', onclick: () => file.click() }), file,
      im.src ? h('p', { className: 'hint', textContent: im.cutout ? 'Click the middle of the face, then set the face size so the circle fits the face.' : 'Click the part that must always stay visible.' }) : null,
      im.src && im.cutout ? h('label', { className: 'f' }, 'Face size', h('input', { type: 'range', min: 8, max: 80, step: .5, value: im.f * 100, oninput: e => { im.f = +(e.target.value / 100).toFixed(3); place(); touch() } })) : null,
      h('p', { className: 'hint', textContent: 'For the coloured wall, use a photo with its background removed (PNG). On iPhone: open the photo, hold your finger on the person, then Share and Save Image.' }))))
  }
  draw(); return box
}

const wa = c => { const d = c.replace(/\D/g, ''); return d.length === 10 ? '977' + d : d }
const enquiryPage = () => enquiries.length ? enquiries.map(e => h('article', { className: 'enq' + (e.done ? ' done' : '') },
  h('h3', { textContent: e.name }), h('p', { className: 'hint', textContent: `${new Date(e.at).toLocaleString()}   ${e.topic}${e.date ? '   For ' + e.date : ''}` }),
  h('p', {}, e.contact.includes('@') ? h('a', { href: 'mailto:' + encodeURIComponent(e.contact).replace('%40', '@'), textContent: e.contact }) : h('a', { href: 'https://wa.me/' + wa(e.contact), target: '_blank', rel: 'noopener', textContent: e.contact })),
  e.message ? h('p', { textContent: e.message }) : null,
  h('div', { className: 'row' }, h('button', { textContent: e.done ? 'Mark as new' : 'Mark as done', onclick: act(async () => { await api('enquiry-done', 'POST', { id: e.id, done: !e.done }); e.done = !e.done; draw() }) }), h('button', { textContent: 'Delete', onclick: act(async () => { if (!confirm(`Delete the enquiry from ${e.name}? This cannot be undone.`)) return; await api('enquiry-delete', 'POST', { id: e.id }); enquiries = enquiries.filter(x => x !== e); draw() }) }))
)) : [h('p', { textContent: 'No enquiries yet. Messages from the website form will appear here.' })]
const secret = (name, text, auto) => h('label', { className: 'f' }, text, h('input', { type: 'password', name, required: true, autocomplete: auto, minLength: auto === 'new-password' ? 10 : 0 }))
const passwordPage = () => [h('form', { className: 'form', style: 'padding:0', onsubmit: act(async e => { const f = e.target; await api('password', 'POST', { current: f.current.value, next: f.next.value }); f.reset(); say('Password changed.') }) }, secret('current', 'Current password', 'current-password'), secret('next', 'New password (at least 10 characters)', 'new-password'), h('div', {}, h('button', { className: 'main', textContent: 'Change password' })))]

function draw() {
  const fresh = enquiries.filter(e => !e.done).length, names = { enquiries: 'Enquiries' + (fresh ? ` (${fresh} new)` : ''), ...TABS, password: 'Password' }, editing = tab in TABS
  const link = k => h('button', { textContent: names[k], ariaCurrent: String(k === tab), onclick: () => { tab = k; draw(); scrollTo(0, 0) } })
  app.replaceChildren(h('div', { className: 'shell' },
    h('aside', {}, h('h1', { textContent: C.site.name }), link('enquiries'), h('hr'), ...Object.keys(TABS).map(link), h('hr'), link('password'), h('button', { textContent: 'Log out', onclick: act(async () => { if (dirty && !confirm('You have changes that are not saved. Log out anyway?')) return; dirty = false; await api('logout', 'POST'); gate() }) })),
    h('div', {}, h('div', { className: 'bar' }, h('h2', { textContent: names[tab] }), h('a', { href: '/', target: '_blank', textContent: 'View website' }),
      editing || dirty ? h('button', { textContent: 'Undo last save', disabled: !canUndo, onclick: act(async () => { if (!confirm('Go back to the version before your last save?')) return; await api('undo', 'POST'); dirty = false; await load(); say('The earlier version is back on the website.') }) }) : null,
      editing || dirty ? h('button', { id: 'save', className: 'main', textContent: 'Save changes', disabled: !dirty, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await api('content', 'PUT', C); dirty = false; canUndo = true; say('Saved. The website shows it within a minute.'); draw() } catch (x) { b.disabled = false; say(x.message[0].toUpperCase() + x.message.slice(1), true) } } }) : null),
      h('div', { className: 'form' }, ...(tab === 'enquiries' ? enquiryPage() : tab === 'password' ? passwordPage() : fields(C[tab], SEED[tab], tab)).filter(Boolean)))))
}
async function load() { ({ content: C, seed: SEED, enquiries, canUndo } = await api('state')); draw() }
async function gate() {
  const me = await api('me')
  if (me.in) return load()
  const first = !me.hasPassword
  app.replaceChildren(first && !me.canSetUp ? h('div', { className: 'gate' }, h('h1', { textContent: 'Not set up yet' }), h('p', { textContent: 'Choose the first password on the computer that runs the website, or set ADMIN_PASSWORD on the host.' }))
    : h('form', { className: 'gate', onsubmit: act(async e => { await api(first ? 'setup' : 'login', 'POST', { password: e.target.password.value }); await load() }) }, h('h1', { textContent: first ? 'Choose a password' : 'Log in' }), first ? h('p', { textContent: 'This password protects the admin. Use at least 10 characters and keep it safe.' }) : null, secret('password', 'Password', first ? 'new-password' : 'current-password'), h('button', { className: 'main', textContent: first ? 'Save and open admin' : 'Log in' })))
}
setInterval(async () => { if (document.hidden || !C || dirty || tab !== 'enquiries') return; try { const s = await api('state'); if (JSON.stringify(s.enquiries) !== JSON.stringify(enquiries)) { enquiries = s.enquiries; draw() } } catch {} }, 30000)
gate().catch(e => say(e.message, true))
