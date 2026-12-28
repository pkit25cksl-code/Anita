const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)]
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, phone = matchMedia('(max-width: 700px)')
document.documentElement.classList.add('js')

// Header and menu
const top_ = $('.top'), hero = $('.hero'), menu = $('.menu')
new IntersectionObserver(([e]) => top_.classList.toggle('solid', e.intersectionRatio < .93), { threshold: [.93] }).observe(hero)
const setMenu = on => { top_.classList.toggle('open', on); menu.setAttribute('aria-expanded', on); menu.textContent = on ? 'Close' : 'Menu' }
menu.onclick = () => setMenu(!top_.classList.contains('open'))
$('#nav').onclick = () => setMenu(false)
addEventListener('keydown', e => { if (e.key === 'Escape' && top_.classList.contains('open')) { setMenu(false); menu.focus() } })

// Cover: a magazine cover that keeps changing
const covers = $$('.cover'), picks = $$('.pick'), pause = $('.pause'), secs = +hero.dataset.seconds
let now = 0, timer, held = still, away = false
hero.style.setProperty('--secs', secs + 's')
const fit = () => { // the masthead always runs edge to edge
  const s = $('.mast span'); if (!s) return
  hero.style.removeProperty('--ms')
  const g = parseFloat(getComputedStyle(top_).paddingLeft), size = parseFloat(getComputedStyle(s).fontSize)
  hero.style.setProperty('--ms', Math.min(size * (innerWidth - 2 * g) / s.getBoundingClientRect().width, innerHeight * .82) + 'px')
}
const paintHeader = () => { const c = covers[now] && getComputedStyle(covers[now]); if (!c) return; for (const el of [hero, top_]) el.style.setProperty('--hero-on', c.getPropertyValue('--on')); hero.style.setProperty('--hero-mast', c.getPropertyValue('--mast')) }
const go = i => {
  if (i !== now) {
    covers.forEach(c => c.classList.remove('was'))
    covers[now].classList.replace('on', 'was'); covers[now = i].classList.add('on')
    picks.forEach((p, k) => p.setAttribute('aria-current', k === i)); paintHeader()
  }
  clearTimeout(timer)
  const run = !held && !away && covers.length > 1
  hero.classList.toggle('held', !run)
  if (run) timer = setTimeout(async () => { const n = (now + 1) % covers.length; await $('.cut, .photo', covers[n])?.decode?.().catch(() => {}); if (!held && !away) go(n) }, secs * 1000)
}
picks.forEach((p, i) => p.onclick = () => go(i))
const hold = on => { held = on; if (pause) { pause.textContent = on ? 'Play' : 'Pause'; pause.setAttribute('aria-pressed', on) } go(now) }
if (pause) pause.onclick = () => hold(!held)
new IntersectionObserver(([e]) => { away = !e.isIntersecting; go(now) }).observe(hero)
document.addEventListener('visibilitychange', () => { away = document.hidden; go(now) })
fit(); document.fonts.ready.then(fit); addEventListener('resize', fit); paintHeader(); hold(still)
addEventListener('load', () => covers.forEach(c => $('img', c)?.setAttribute('loading', 'eager')))
if (!still && matchMedia('(hover: hover)').matches) hero.onpointermove = e => { hero.style.setProperty('--px', e.clientX / innerWidth * 2 - 1); hero.style.setProperty('--py', e.clientY / innerHeight * 2 - 1) }

// Phone: swipe the cover, tap a skill to read about it, read the rest of About
const swipe = (el, go_) => {
  let x, y
  el.addEventListener('touchstart', e => { [x, y] = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : [] }, { passive: true })
  el.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; if (Math.abs(dx) > 45 && Math.abs(dx) > 1.6 * Math.abs(dy)) go_(dx < 0 ? 1 : -1) }, { passive: true })
}
if (covers.length > 1) swipe(hero, d => { if (phone.matches) go((now + d + covers.length) % covers.length) })
const skills = $$('.skills details')
const fold = () => skills.forEach(d => { d.open = !phone.matches; $('summary', d).tabIndex = phone.matches ? 0 : -1 })
fold(); phone.addEventListener('change', fold)
const more = $('.more')
if (more) more.onclick = () => { const all = $('.cols').classList.toggle('all'); more.setAttribute('aria-expanded', all); more.textContent = all ? 'Read less' : 'Read more' }

// Things that happen once, when you reach them
const count = el => {
  const m = /^([\d,]+)(.*)$/s.exec(el.textContent); if (!m || still) return
  const end = +m[1].replaceAll(',', ''), t0 = performance.now(), full = el.innerHTML, rest_ = full.slice(m[1].length)
  el.setAttribute('aria-label', el.textContent)
  const step = t => { const k = Math.min(1, (t - t0) / 1500); el.innerHTML = k < 1 ? Math.round(end * (1 - (1 - k) ** 3)).toLocaleString('en') + rest_ : full; if (k < 1) requestAnimationFrame(step) }
  requestAnimationFrame(step)
}
const seen = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; seen.unobserve(e.target); e.target.classList.add('in'); e.target.closest('.about')?.classList.add('in'); if (e.target.matches('[data-count]')) count(e.target) }), { threshold: .3 })
$$('.about .stage, .about .strong, .skin .paint, [data-count]').forEach(el => seen.observe(el))
// Halos and coins rest while they are off screen
const rest = new IntersectionObserver(es => es.forEach(e => $$('.turn, .orbit', e.target).concat($$('.garland img', e.target)).forEach(a => a.style.animationPlayState = e.isIntersecting ? '' : 'paused')))
$$('.intro, .bridal, .skills').forEach(s => rest.observe(s))

// Looks: filter
const cards = $$('.card')
const showKind = kind => {
  cards.forEach(c => { c.hidden = !!kind && c.dataset.kind !== kind; c.classList.remove('lead-card') })
  const list = cards.filter(c => !c.hidden)
  // Large cards take four places. This many of them always fills the last row of four.
  const n = list.length, big = n > 4 ? n % 4 : 0
  for (let k = 0; k < big; k++) list[n === 6 ? k : 1 + Math.floor(k * n / big)].classList.add('lead-card')
  const grid = $('.grid'); if (grid) { grid.classList.toggle('few', n < 4); grid.style.setProperty('--count', n) }
  $$('.filter button').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === kind))
  if (grid) { grid.scrollLeft = 0; place() }
}
// On a phone the looks are a gallery you swipe: say which one is in the middle
const place = () => {
  const l = cards.filter(c => !c.hidden), mid = innerWidth / 2
  const n = l.findIndex(c => c.getBoundingClientRect().right > mid), at = n < 0 ? l.length - 1 : n
  l.forEach((c, i) => c.classList.toggle('mid', i === at)) // only this one shows its name
  $('.place').textContent = `${at + 1} / ${l.length}`
}
$('.grid')?.addEventListener('scroll', place, { passive: true })
showKind('')
$('.filter')?.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  if (!document.startViewTransition || still) return showKind(b.dataset.kind)
  cards.forEach((c, i) => c.style.viewTransitionName = 'card' + i)
  document.startViewTransition(() => showKind(b.dataset.kind)).finished.finally(() => cards.forEach(c => c.style.viewTransitionName = ''))
})

// Looks: open one
const view = $('.view'); let open_ = 0
const show = card => {
  open_ = cards.indexOf(card)
  const stage = $('.stage', view); stage.style.cssText = card.style.cssText
  stage.replaceChildren($('.fig, .photo', card).cloneNode(true))
  const f = $('.fig', stage); if (f) f.insertAdjacentHTML('afterbegin', '<div class="ring" aria-hidden="true"><svg class="turn"><use href="#halo"/></svg></div>')
  $('h2', view).textContent = card.dataset.name; $('.kind', view).textContent = card.dataset.kind
  const p = $('.paint', view); p.classList.remove('in'); p.innerHTML = $('.shades', card).innerHTML
  $$('.shade', p).forEach((s, i) => s.insertAdjacentHTML('beforeend', `<b>${['Eyes', 'Cheeks', 'Lips'][i]}</b>`))
  view.setAttribute('aria-label', card.dataset.name)
  if (!view.open) view.showModal()
  p.offsetWidth; p.classList.add('in')
  history.replaceState(null, '', '#' + card.id)
}
const step = d => { const l = cards.filter(c => !c.hidden); show(l[(l.indexOf(cards[open_]) + d + l.length) % l.length]) }
document.addEventListener('click', e => {
  const a = e.target.closest('.card, [data-open]'); if (!a || e.metaKey || e.ctrlKey) return
  const card = document.getElementById(a.dataset.open || a.id); if (!card) return
  e.preventDefault(); if (card.hidden) showKind(''); show(card)
})
$('.prev').onclick = () => step(-1); $('.next').onclick = () => step(1); $('.close').onclick = () => view.close()
view.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1) })
view.addEventListener('close', () => history.replaceState(null, '', location.pathname))
swipe(view, d => { if (phone.matches) step(d) })
const linked = location.hash && cards.find(c => '#' + c.id === location.hash); if (linked) show(linked)

// Enquiry
const form = $('form'), status = $('.status')
$('.ask').onclick = () => { view.close(); if (!form) return; form.message.value = `I would like to ask about this look: ${cards[open_].dataset.name}.`; form.scrollIntoView({ block: 'center' }); form.elements.name.focus({ preventScroll: true }) }
if (form) form.onsubmit = async e => {
  e.preventDefault()
  const b = $('button', form), data = new FormData(form); b.disabled = true; status.textContent = 'Sending…'
  try {
    const r = await fetch(form.action, { method: 'POST', body: new URLSearchParams(data), headers: { accept: 'application/json' } }), j = await r.json()
    if (!r.ok) throw Error(j.error)
    const text = `Hello, I am ${data.get('name')}. ${data.get('topic')}${data.get('date') ? ', ' + data.get('date') : ''}. ${data.get('message')}`
    status.textContent = 'Thank you. Your enquiry has been sent. '
    status.append(Object.assign(document.createElement('a'), { href: form.dataset.wa + '?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener', textContent: 'Also send it on WhatsApp' }))
    form.reset()
  } catch (err) { status.textContent = err instanceof TypeError ? 'No connection. Please try again, or use WhatsApp above.' : err.message }
  b.disabled = false
}
