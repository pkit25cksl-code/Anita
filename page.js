// Turns the saved content into the public page. Every value from the admin goes through esc().
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const lines = s => esc(s).replace(/\n/g, '<br>')
const num = s => esc(s).replace(/\+/g, '<i class="plus">+</i>') // the display face draws a hairline plus

const lum = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0)
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
export const readable = (wall, options) => options.reduce((a, b) => contrast(wall, b) > contrast(wall, a) ? b : a)
// Any wall colour chosen in the admin gets text and ornament colours that stay readable on it
const wall = hex => `--wall:${hex};--on:${readable(hex, ['#fff8ee', '#2a1613'])};--line:${readable(hex, ['#f1d08a', '#8c101c'])}`

const HALO = (() => {
  const p = (r, a) => `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`, T = 2 * Math.PI, N = 32
  let d = ''
  for (let i = 0; i < 96; i++) d += `M${p(30, T * i / 96)}L${p(80, T * i / 96)}`
  for (let i = 0; i < N; i++) for (const z of [1, .6]) { const a = T * i / N, w = Math.PI / N * z; d += `M${p(120, a - w)}C${p(120 + 11 * z, a - w * 1.05)} ${p(120 + 15 * z, a - w * .35)} ${p(120 + 20 * z, a)}C${p(120 + 15 * z, a + w * .35)} ${p(120 + 11 * z, a + w * 1.05)} ${p(120, a + w)}` }
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="halo" viewBox="-142 -142 284 284"><g fill="none" stroke="currentColor" stroke-width=".9">${[80, 83, 117, 120].map(r => `<circle r="${r}"/>`).join('')}<path d="${d}"/></g></symbol></svg>`
})()
const coin = i => `/img/coin${i % 8}.webp`

// A photo. Cutouts are placed by the face (x, y = its centre, f = its width), so they fit any screen shape.
const fig = (im, alt, { halo, orbit, eager } = {}) => {
  const img = `<img src="${esc(im.src)}" width="${im.w}" height="${im.h}" alt="${esc(alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"`
  if (!im.cutout) return `${img} class="photo" style="object-position:${im.x * 100}% ${im.y * 100}%">`
  const ring = halo ? `<div class="ring" aria-hidden="true"><svg class="turn"><use href="#halo"/></svg>${orbit ? `<div class="orbit">${Array.from({ length: 28 }, (_, i) => `<img src="${coin(i)}" alt="" width="150" height="150" loading="lazy" style="--i:${i}">`).join('')}</div>` : ''}</div>` : ''
  return `<div class="fig${im.wide ? ' wide' : ''}" style="--x:${im.x};--y:${im.y};--f:${Math.max(.05, im.f)};--ar:${im.h / Math.max(1, im.w)}">${ring}${img} class="cut"></div>`
}
const shades = (o, labels) => ['eye', 'cheek', 'lip'].map((k, i) => `<span class="shade"><i class="smear ${k}" style="--c:${o[k]};--d:${i}"></i>${labels ? `<b>${['Eyes', 'Cheeks', 'Lips'][i]}</b>` : ''}</span>`).join('')

export function render(c, { sent, origin } = {}) {
  const { site, hero, introduction: intro, about, skills, bridal, looks, skin, experience: ex, contact } = c
  const seen = {}
  const all = looks.items.filter(l => l.show).map(l => {
    const s = l.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'look'
    return { ...l, id: 'look-' + s + ((seen[s] = (seen[s] || 0) + 1) > 1 ? '-' + seen[s] : '') }
  })
  const bands = all.filter(l => l.featured), kinds = [...new Set(all.map(l => l.category))]
  const wa = 'https://wa.me/' + contact.phone.replace(/\D/g, '')
  const nav = [[looks, 'looks'], [about, 'about'], [skills, 'skills'], [ex, 'experience']].filter(([s]) => s.show).map(([s, id]) => `<a href="#${id}">${esc(s.title)}</a>`).join('') + (contact.show ? '<a href="#contact" class="cta">Contact</a>' : '')
  const alt = n => `${n}, makeup by ${site.name}`

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(site.title)}</title>
<meta name="description" content="${esc(site.description)}">
<meta property="og:title" content="${esc(site.title)}">
<meta property="og:description" content="${esc(site.description)}">
${origin && hero.covers[0] ? `<meta property="og:image" content="${esc(origin.replace(/\/$/, '') + hero.covers[0].image.src)}">` : ''}
<meta name="theme-color" content="#fbf4ea" media="(max-width: 700px)">
<meta name="theme-color" content="#4a0911">
<link rel="icon" href="/img/coin2.webp">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400..700&family=DM+Serif+Display:ital@0;1&display=swap">
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
</head>
<body>
${HALO}
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="name" href="#top">${esc(site.name)}</a>
  <button class="menu" aria-expanded="false" aria-controls="nav">Menu</button>
  <nav id="nav" aria-label="Main">${nav}</nav>
</header>

<main id="main">
<section class="hero" id="top" data-seconds="${Math.max(3, hero.seconds)}" aria-label="Cover">
  <h1 class="sr">${esc(site.title)}</h1>
  <div class="covers">${hero.covers.map((v, i) => `
    <div class="cover${i ? '' : ' on'}" style="${wall(v.wall)};--mast:${v.masthead};--n:${Math.max(3, hero.masthead.length)}" data-name="${esc(v.name)}">
      <div class="mast" aria-hidden="true"><span>${esc(hero.masthead)}</span></div>${fig(v.image, alt(v.name), { eager: !i })}
    </div>`).join('')}
  </div>
  <dl class="facts">${hero.numbers.map(n => `<div><dt>${num(n.value)}</dt><dd>${lines(n.text)}</dd></div>`).join('')}</dl>
  <div class="base">
    <p class="quote">${esc(hero.quote)} <em>${esc(hero.strong)}</em></p>
    <div class="side">
      ${hero.covers.length > 1 ? `<div class="picker"><button class="pause" aria-pressed="false">Pause</button>${hero.covers.map((v, i) => `<button class="pick" aria-current="${!i}" aria-label="${esc(v.name)}"><span>${esc(v.name)}</span></button>`).join('')}</div>` : ''}
      <p>${lines(hero.credit)}<br>${esc(hero.right)}</p>
    </div>
  </div>
</section>

${intro.show ? `<section class="intro split" id="introduction" style="${wall(intro.wall)}">
  <div class="stage">${fig(intro.image, alt(intro.name), { halo: true, orbit: true })}</div>
  <div class="words">
    <h2>${esc(intro.title)}</h2>
    <p class="lead">${lines(intro.lead)}</p>
    <p>${lines(intro.text)}</p>
    <p class="bridge">${esc(intro.bridge)}</p>
    <p class="big">${lines(intro.strong)}</p>
    <p class="cap">${esc(intro.name)}</p>
  </div>
</section>` : ''}

${bridal.show && bands.length ? `<section class="bridal" id="bridal" style="${wall(bands[0].wall)}">
  <div class="title"><h2>${esc(bridal.title)}</h2><p>${lines(bridal.text)}</p></div>
  <div class="bands">${bands.map(l => `
    <a class="band" href="#${l.id}" data-open="${l.id}" style="${wall(l.wall)}">
      <div class="stage">${fig(l.image, '', { halo: true })}</div>
      <span class="label">${esc(l.name)}</span>
    </a>`).join('')}
  </div>
</section>` : ''}

${about.show ? `<section class="about split" id="about">
  <div class="stage wall" style="${wall(about.wall)}">${fig(about.image, alt(about.name))}<div class="veil" aria-hidden="true"></div></div>
  <div class="words">
    <h2 class="kicker">${esc(about.title)}</h2>
    <p class="lead">${lines(about.lead)}</p>
    <p class="strong"><em>${esc(about.strong)}</em></p>
    <div class="cols">${about.paragraphs.map(p => `<p>${lines(p)}</p>`).join('')}</div>
    ${about.paragraphs.length > 1 ? '<button class="more" aria-expanded="false">Read more</button>' : ''}
    <p class="cap">${esc(about.name)}</p>
  </div>
</section>` : ''}

${skills.show ? `<section class="skills" id="skills" style="${wall(skills.wall)}">
  <div class="garland" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0Q50 200 100 0"/><path d="M0 0Q50 200 100 0"/></svg>${Array.from({ length: 21 }, (_, i) => { const u = i / 20; return `<img src="${coin(i)}" alt="" width="150" height="150" loading="lazy" style="left:${u * 100}%;top:${(400 * u * (1 - u)).toFixed(1)}%;--i:${i}">` }).join('')}</div>
  <h2>${esc(skills.title)}</h2>
  <ul>${skills.items.map(s => `<li><details open><summary><h3>${esc(s.title)}</h3></summary><p>${lines(s.text)}</p></details></li>`).join('')}</ul>
</section>` : ''}

${looks.show ? `<section class="looks" id="looks">
  <div class="bar"><h2>${esc(looks.title)}</h2>
  ${kinds.length > 1 ? `<div class="filter" role="group" aria-label="Filter looks">${['All', ...kinds].map((k, i) => `<button aria-pressed="${!i}" data-kind="${i ? esc(k) : ''}">${esc(k)}</button>`).join('')}</div>` : ''}</div>
  <div class="grid">${all.map(l => `
    <a class="card wall" id="${l.id}" href="#${l.id}" data-kind="${esc(l.category)}" data-name="${esc(l.name)}" style="${wall(l.wall)}">
      <div class="shot">${fig(l.image, alt(l.name))}</div>
      <span class="tag"><strong>${esc(l.name)}</strong><span class="shades" aria-hidden="true">${shades(l)}</span></span>
    </a>`).join('')}
  </div>
  <p class="place" aria-hidden="true"></p>
</section>` : ''}

${skin.show ? `<section class="skin split" id="skin">
  <div class="stage">${fig(skin.image, alt(skin.name))}</div>
  <div class="words">
    <h2>${esc(skin.title)}</h2>
    <p class="lead2">${lines(skin.text)}</p>
    <div class="shades paint">${shades(skin, true)}</div>
    <p class="cap"><b>${esc(skin.name)}</b><br>${esc(skin.note)}</p>
  </div>
</section>` : ''}

${ex.show ? `<section class="experience split" id="experience">
  <div class="words">
    <h2>${esc(ex.title)}</h2>
    <p class="role">${esc(ex.role)}</p><p>${esc(ex.place)}</p>
    <dl>${ex.numbers.map(n => `<div><dt data-count>${num(n.value)}</dt><dd>${lines(n.text)}</dd></div>`).join('')}</dl>
    <p class="role">${lines(ex.closing)}</p>
  </div>
  <div class="stage">${fig(ex.image, 'Close view of bridal jewellery')}</div>
</section>` : ''}

${contact.show ? `<section class="contact split" id="contact" style="${wall(contact.wall)}">
  <div class="stage">${fig(contact.image, alt(contact.name))}<p class="cap">${esc(contact.name)}</p></div>
  <div class="words">
    <h2>${esc(contact.title)}</h2>
    <p class="lead2">${lines(contact.text)}</p>
    <p class="sign"><em>${esc(contact.signature)}</em></p>
    <dl class="ways">
      <div><dt>Phone / WhatsApp</dt><dd><a href="${wa}" target="_blank" rel="noopener">${esc(contact.phone)}</a></dd></div>
      <div><dt>Email</dt><dd><a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a></dd></div>
      ${contact.instagram ? `<div><dt>Instagram</dt><dd><a href="${esc(contact.instagram)}" target="_blank" rel="noopener">${esc(contact.instagram.replace(/\/+$/, '').split('/').pop())}</a></dd></div>` : ''}
      <div><dt>Studio</dt><dd>${lines(contact.address)}</dd></div>
    </dl>
    <p class="role">${lines(contact.available)}</p>
    <form action="/api/enquiry" method="post" data-wa="${wa}">
      <label>Your name<input name="name" required maxlength="100" autocomplete="name"></label>
      <label>Phone or email<input name="contact" required maxlength="120" autocomplete="email"></label>
      <label>What is it about?<select name="topic">${contact.topics.map(t => `<option>${esc(t)}</option>`).join('')}</select></label>
      <label>Date, if you have one<input type="date" name="date"></label>
      <label class="wide">Message<textarea name="message" rows="4" maxlength="3000"></textarea></label>
      <label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
      <button>Send enquiry</button>
      <p class="status" role="status">${sent ? 'Thank you. Your enquiry has been sent.' : ''}</p>
    </form>
  </div>
</section>` : ''}
</main>

<footer><p>${lines(contact.address)}</p><p><a href="#top">Back to top</a></p></footer>

<dialog class="view" aria-label="Look">
  <div class="stage wall"></div>
  <div class="words">
    <button class="close">Close</button>
    <p class="kind"></p><h2></h2>
    <div class="shades paint"></div>
    <div class="acts"><button class="ask">Ask about this look</button><button class="prev">Previous</button><button class="next">Next</button></div>
  </div>
</dialog>
</body>
</html>`
}
