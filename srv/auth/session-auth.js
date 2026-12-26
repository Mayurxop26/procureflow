// Tells CAP who is calling. CAP runs this before every service request.
const cds = require('@sap/cds')
const { findSession, readToken } = require('./sessions')

const ROLES = { EMPLOYEE: 'Employee', MANAGER: 'Manager', ADMIN: 'Admin' }

/** Reads the user on each request, so a deactivation or role change applies at once. */
async function currentUser(req) {
  const ID = findSession(readToken(req))
  if (!ID) return
  return SELECT.one.from('procureflow.Users')
    .columns('ID', 'fullName', 'email', 'role', 'department_code')
    .where({ ID, active: true })
}

async function sessionAuth(req, res, next) {
  try {
    const user = await currentUser(req)
    cds.context.user = user
      ? new cds.User({
          id: user.email,
          roles: [ROLES[user.role]],
          attr: { userID: user.ID, department: user.department_code }
        })
      : new cds.User.Anonymous()
    next()
  } catch (error) {
    next(error)
  }
}

module.exports = sessionAuth
module.exports.currentUser = currentUser
