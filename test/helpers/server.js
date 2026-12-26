// Starts the real application on a free port with a private in-memory database.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const cds = require('@sap/cds')

const readme = readFileSync(join(__dirname, '../data/README.md'), 'utf8')
const DEMO_PASSWORD = readme.match(/demo password: `(.+?)`/)[1]
const mail = name => `${name}@procureflow.example`

let server

async function start() {
  cds.log.Logger = () => ({
    trace() {}, debug() {}, log() {}, info() {}, warn() {}, error() {}, setFormat() {}
  })
  cds.env.requires.db.credentials = { url: ':memory:' }
  await cds.exec('all', '--in-memory', '--port', '0')
  server = cds.app.server
}

async function stop() {
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await cds.shutdown?.()
}

/** Sends a request and returns { status, body, headers }. */
async function call(method, path, { cookie, body, headers } = {}) {
  const response = await fetch(cds.server.url + path, {
    method,
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { cookie }), ...headers },
    body: body && JSON.stringify(body)
  })
  const text = await response.text()
  let parsed = text
  try { parsed = text ? JSON.parse(text) : undefined } catch { /* not JSON */ }
  return { status: response.status, body: parsed, headers: response.headers }
}

const tryLogin = (email, password) => call('POST', '/auth/login', { body: { email, password } })

/** Signs in and returns a client that sends the session cookie. */
async function signIn(name, password = DEMO_PASSWORD) {
  const { status, headers } = await tryLogin(mail(name), password)
  if (status !== 200) throw new Error(`Login of ${name} failed with ${status}`)
  const cookie = headers.get('set-cookie').split(';')[0]
  const send = method => (path, body) => call(method, path, { cookie, body })
  return { cookie, get: send('GET'), post: send('POST'), patch: send('PATCH'), put: send('PUT'), delete: send('DELETE') }
}

module.exports = { start, stop, call, tryLogin, signIn, mail, DEMO_PASSWORD }
