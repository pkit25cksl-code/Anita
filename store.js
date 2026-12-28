// Where everything the site saves is kept: the data/ folder on a computer, a private Vercel Blob store on Vercel.
import fs from 'node:fs'
import path from 'node:path'

export class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status } }

export const onVercel = !!process.env.VERCEL
const blob = onVercel ? await import('@vercel/blob') : null // only Vercel needs the package
export const ready = !onVercel || !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN)
const needStore = () => { if (!ready) throw new Bad('Storage is not connected yet. In Vercel, open Storage, create a private Blob store, connect it to this project and redeploy.', 503) }

const DATA = process.env.DATA_DIR || path.join(import.meta.dirname, 'data')
const at = n => path.join(DATA, n)
if (!onVercel) fs.mkdirSync(at('uploads'), { recursive: true })

const get = async (n, useCache) => {
  const r = await blob.get(n, { access: 'private', useCache })
  return r && { data: Buffer.from(await new Response(r.stream).arrayBuffer()), etag: r.blob.etag.replace(/^W\//, '') }
}
const put = (n, data, options) => blob.put(n, data, { access: 'private', ...options })

export async function read(n, fallback) {
  if (blob) { const r = ready && await get(n, false); return r ? JSON.parse(r.data) : fallback }
  return fs.existsSync(at(n)) ? JSON.parse(fs.readFileSync(at(n), 'utf8')) : fallback
}
export async function write(n, v) {
  needStore()
  const text = JSON.stringify(v, null, 1)
  if (blob) return void await put(n, text, { allowOverwrite: true })
  fs.writeFileSync(at(n + '.tmp'), text, { mode: 0o600 }) // write beside, then rename, so a crash can never leave half a file
  fs.renameSync(at(n + '.tmp'), at(n))
}
// Change a list that visitors and the admin may both be writing to. If someone else saved in between, read again and retry.
export async function update(n, fallback, change) {
  needStore()
  if (!blob) { // nothing awaits between reading and writing here, so two requests cannot mix
    const v = change(fs.existsSync(at(n)) ? JSON.parse(fs.readFileSync(at(n), 'utf8')) : fallback)
    return write(n, v)
  }
  for (let tries = 0; ; tries++) {
    const old = await get(n, false)
    const text = JSON.stringify(change(old ? JSON.parse(old.data) : fallback), null, 1)
    try { return void await put(n, text, old ? { ifMatch: old.etag, allowOverwrite: true } : {}) } catch (e) {
      const clash = e instanceof blob.BlobPreconditionFailedError || (!old && await get(n, false))
      if (!clash || tries > 5) throw e
      await new Promise(r => setTimeout(r, Math.random() * 200 * (tries + 1)))
    }
  }
}
export async function savePhoto(name, data) {
  needStore()
  if (blob) await put('uploads/' + name, data); else fs.writeFileSync(at('uploads/' + name), data)
}
export async function photo(name) {
  if (blob) return ready ? (await get('uploads/' + name))?.data : undefined
  return fs.existsSync(at('uploads/' + name)) ? fs.readFileSync(at('uploads/' + name)) : undefined
}
