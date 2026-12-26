const cds = require('@sap/cds')
const { hashPassword, passwordProblem } = require('./auth/passwords')
const { endSessionsOfUser } = require('./auth/sessions')

const DB_USERS = 'procureflow.Users'
const DB_DEPARTMENTS = 'procureflow.Departments'
const EMAIL = /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[^\s@<>"(),;:\\]+$/
const DEPARTMENT_CODE = /^[A-Z0-9]{2,10}$/

module.exports = class AdminService extends cds.ApplicationService {
  init() {
    const { Users, Departments } = this.entities

    /** Emails are stored in lower case, so the unique rule and login ignore capitals. */
    const checkEmail = async (req, ownID) => {
      const email = req.data.email.trim().toLowerCase()
      if (!EMAIL.test(email)) return req.reject(400, 'Enter a valid email address.', 'email')
      const existing = await SELECT.one.from(DB_USERS).columns('ID').where({ email })
      if (existing && existing.ID !== ownID) return req.reject(409, 'Another user already has this email.', 'email')
      return email
    }

    const checkPassword = req => {
      const problem = passwordProblem(req.data.password)
      if (problem) return req.reject(400, problem, 'password')
    }

    this.on('createUser', async req => {
      const { fullName, role, department_code, password } = req.data
      checkPassword(req)
      const email = await checkEmail(req)
      if (!(await SELECT.one.from(DB_DEPARTMENTS).where({ code: department_code }))) {
        return req.reject(400, 'This department does not exist.', 'department_code')
      }
      const ID = cds.utils.uuid()
      await INSERT.into(DB_USERS).entries({
        ID, fullName: fullName.trim(), email, role, department_code, active: true,
        passwordHash: await hashPassword(password)
      })
      return SELECT.one.from(Users).where({ ID })
    })

    this.on('setPassword', Users, async req => {
      const { ID } = req.params.at(-1)
      checkPassword(req)
      const passwordHash = await hashPassword(req.data.password)
      if (!(await UPDATE(DB_USERS).set({ passwordHash }).where({ ID }))) return req.reject(404, 'User not found.')
      endSessionsOfUser(ID)
      req.notify('The new password is set. The user must sign in again.')
    })

    this.before(['CREATE', 'DELETE'], Users, req =>
      req.reject(405, req.event === 'CREATE' ? 'Use createUser instead.' : 'Deactivate the user instead of deleting them.'))

    this.before('UPDATE', Users, async req => {
      const { ID } = req.params.at(-1)
      // PUT on an unknown ID would otherwise create a user without a password.
      if (!(await SELECT.one.from(DB_USERS).columns('ID').where({ ID }))) return req.reject(404, 'User not found.')
      const { active, role, email } = req.data
      const isSelf = ID === req.user.attr.userID
      if (isSelf && (active === false || (role && role !== 'ADMIN'))) {
        return req.reject(409, 'You cannot deactivate yourself or remove your own admin role.')
      }
      if (email) req.data.email = await checkEmail(req, ID)
    })

    this.before('CREATE', Departments, async req => {
      const { code } = req.data
      if (!DEPARTMENT_CODE.test(code)) return req.reject(400, 'Use 2 to 10 capital letters or digits for the code.', 'code')
      if (await SELECT.one.from(DB_DEPARTMENTS).columns('code').where({ code })) {
        return req.reject(409, 'Another department already has this code.', 'code')
      }
    })

    this.before('DELETE', Departments, async req => {
      const { code } = req.params.at(-1)
      if (await SELECT.one.from(DB_USERS).columns('ID').where({ department_code: code })) {
        return req.reject(409, 'This department still has users.')
      }
    })

    return super.init()
  }
}
