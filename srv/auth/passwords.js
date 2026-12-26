// Hashes and checks passwords with scrypt, from Node's built-in crypto module.
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto')
const { promisify } = require('node:util')

const scryptAsync = promisify(scrypt)
const COST = { N: 16384, r: 8, p: 1 }
const KEY_LENGTH = 64
const MIN_LENGTH = 10
const MAX_LENGTH = 128

/** Returns scrypt$N$r$p$salt$key, so the settings can be raised later without breaking old hashes. */
async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, KEY_LENGTH, COST)
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$')
}

async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, key] = stored.split('$')
  if (scheme !== 'scrypt') return false
  const expected = Buffer.from(key, 'base64')
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p })
  return timingSafeEqual(actual, expected)
}

/** Returns a message if the password breaks the rules, otherwise undefined. */
function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < MIN_LENGTH || password.length > MAX_LENGTH) {
    return `The password must have ${MIN_LENGTH} to ${MAX_LENGTH} characters.`
  }
}

module.exports = { hashPassword, verifyPassword, passwordProblem, MAX_LENGTH }
