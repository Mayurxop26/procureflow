// Login, logout and "who am I" endpoints.
const cds = require('@sap/cds')
const express = require('express')
const { hashPassword, verifyPassword, MAX_LENGTH } = require('./passwords')
const { createSession, endSession, readToken, setCookie, clearCookie } = require('./sessions')
const { isLocked, addFailure, clearFailures } = require('./login-limiter')
const { currentUser } = require('./session-auth')

const profile = user => ({
  ID: user.ID, fullName: user.fullName, email: user.email, role: user.role, department: user.department_code
})
const fail = (res, status, message) => res.status(status).json({ error: { code: String(status), message } })

// Checked when the email is unknown, so both cases take equally long.
const dummyHash = hashPassword('no such user')

async function login(req, res) {
  const { email, password } = req.body ?? {}
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password || password.length > MAX_LENGTH) {
    return fail(res, 400, 'Enter your email and password.')
  }
  const address = email.trim().toLowerCase()
  const key = `${req.ip}|${address}`
  if (isLocked(key)) return fail(res, 429, 'Too many failed attempts. Try again in 15 minutes.')

  const user = await SELECT.one.from('procureflow.Users').where({ email: address })
  const correct = await verifyPassword(password, user?.passwordHash ?? (await dummyHash))
  if (!user || !user.active || !correct) {
    addFailure(key)
    return fail(res, 401, 'The email or password is wrong.')
  }
  clearFailures(key)
  endSession(readToken(req))
  setCookie(res, createSession(user.ID))
  res.json(profile(user))
}

function logout(req, res) {
  endSession(readToken(req))
  clearCookie(res)
  res.status(204).end()
}

async function me(req, res) {
  const user = await currentUser(req)
  return user ? res.json(profile(user)) : fail(res, 401, 'Sign in first.')
}

module.exports = function addAuthRoutes(app) {
  const router = express.Router()
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  router.post('/login', express.json({ limit: '10kb' }), login)
  router.post('/logout', logout)
  router.get('/me', me)
  router.use((error, req, res, next) => {
    if (error.status >= 400 && error.status < 500) return fail(res, error.status, 'The request is not valid.')
    cds.log('auth').error(error)
    fail(res, 500, 'Something went wrong.')
  })
  app.use('/auth', router)
}
