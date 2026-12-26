// Slows down password guessing: five wrong passwords lock that email for that address for 15 minutes.
const MAX_FAILURES = 5
const WINDOW_MS = 15 * 60 * 1000
const failures = new Map() // key -> { count, until }

function isLocked(key) {
  const entry = failures.get(key)
  return !!entry && entry.until > Date.now() && entry.count >= MAX_FAILURES
}

function addFailure(key) {
  const now = Date.now()
  for (const [k, entry] of failures) if (entry.until <= now) failures.delete(k)
  failures.set(key, { count: (failures.get(key)?.count ?? 0) + 1, until: now + WINDOW_MS })
}

const clearFailures = key => failures.delete(key)

module.exports = { isLocked, addFailure, clearFailures }
