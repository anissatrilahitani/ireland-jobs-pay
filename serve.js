// Static server for the monitor, plus a live CSO feed.
const http = require('http')
const fs = require('fs')
const path = require('path')
const { getMonitor } = require('./live')

const root = __dirname
const port = Number(process.env.PORT) || 5178
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8'
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }).end(JSON.stringify(body))
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`)
    const urlPath = decodeURIComponent(url.pathname)

    if (urlPath === '/api/monitor') {
      try {
        const payload = await getMonitor({ refresh: url.searchParams.get('refresh') === '1' })
        sendJson(res, 200, payload)
      } catch (err) {
        sendJson(res, 502, { error: 'CSO live fetch failed', detail: String(err.message || err) })
      }
      return
    }

    const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
    let file = path.join(root, relative)
    if (!file.startsWith(root)) {
      res.writeHead(403).end()
      return
    }
    try {
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html')
    } catch {}
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
        return
      }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(data)
    })
  })
  .listen(port, () => console.log(`Ireland Jobs & Pay Monitor on http://localhost:${port}`))
