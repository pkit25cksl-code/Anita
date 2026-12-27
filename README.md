# Anita G.C website

Needs Node 20.11 or newer. Nothing else to install.

    npm start      open http://localhost:8080 and http://localhost:8080/admin
    npm test       check login, saving, uploads and enquiries

The first visit to /admin on this computer asks you to choose the password.
Everything typed, uploaded or received is kept in `data/`. Copy that folder to back the site up.
Forgot the password? Delete `data/password.json`, restart, and choose a new one.

## Files

- `server.js` the server: page, login, saving, uploads, enquiries
- `page.js` turns the content into the public page
- `seed.json` the starting content, and the shape every save is checked against
- `public/` styles, motion, admin page and the starting photos

## Putting it online

Use a host that runs Node and keeps files on a disk between restarts (a small VPS, or a platform with a persistent disk).
Hosts that wipe the disk would lose edits and enquiries. Run `npm start` with:

| Setting | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `ADMIN_PASSWORD` | the first admin password, read only when none is set yet |
| `DATA_DIR` | a folder on the permanent disk |
| `SITE_URL` | the full address, for example `https://example.com` (used for link previews) |
| `TRUST_PROXY` | `1` when the host puts its own HTTPS proxy in front, which most do |

Always serve it over HTTPS. Run one copy only: content is kept in files, not in a shared database.
