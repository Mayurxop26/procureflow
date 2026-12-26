// Keeps login sessions in memory. Restarting the server signs everyone out.
const { createHash, randomBytes } = require('node:crypto')

const SESSION_MS = 8 * 60 * 60 * 1000
const COOKIE = 'procureflow_session'
const sessions = new Map() // hash of token -> { userID, expiresAt }

const hash = token => createHash('sha256').update(token).digest('hex')

function createSession(userID) {
  const now = Date.now()
  for (const [key, session] of sessions) if (session.expiresAt <= now) sessions.delete(key)
  const token = randomBytes(32).toString('base64url')
  sessions.set(hash(token), { userID, expiresAt: now + SESSION_MS })
  return token
}

/** Returns the ID of the signed-in user, or undefined. */
function findSession(token) {
  const session = token && sessions.get(hash(token))
  if (session && session.expiresAt > Date.now()) return session.userID
}

function endSession(token) {
  if (token) sessions.delete(hash(token))
}

function endSessionsOfUser(userID) {
  for (const [key, session] of sessions) if (session.userID === userID) sessions.delete(key)
}

function readToken(req) {
  const cookies = (req.headers.cookie ?? '').split(';').map(c => c.trim())
  return cookies.find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
}

const cookieOptions = () => ({
  httpOnly: true, // scripts in the page cannot read it
  sameSite: 'strict', // other websites cannot use it
  secure: process.env.NODE_ENV === 'production',
  path: '/'
})

const setCookie = (res, token) => res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: SESSION_MS })
const clearCookie = res => res.clearCookie(COOKIE, cookieOptions())

module.exports = {
  createSession, findSession, endSession, endSessionsOfUser, readToken, setCookie, clearCookie
}
