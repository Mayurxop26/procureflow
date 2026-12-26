const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { start, stop, signIn, tryLogin, mail, DEMO_PASSWORD } = require('./helpers/server')

const A = '/odata/v4/admin'
const user = n => `${A}/Users(ID=a0000000-0000-4000-8000-${String(n).padStart(12, '0')},IsActiveEntity=true)`
const PASSWORD = 'A-long-test-password'
const newUser = {
  fullName: 'Test Person', email: 'Test.Person@procureflow.example', role: 'EMPLOYEE', department_code: 'IT', password: PASSWORD
}
let admin

before(async () => { await start(); admin = await signIn('arjun.rao') })
after(stop)

test('analytics add up to the sample data', async () => {
  const read = async entity => (await admin.get(`${A}/${entity}`)).body.value
  const status = Object.fromEntries((await read('StatusSummary')).map(s => [s.status, [s.requests, Number(s.amount)]]))
  assert.deepEqual(status, {
    APPROVED: [5, 290819.35], DRAFT: [1, 26999.97], PENDING_APPROVAL: [3, 142288], REJECTED: [2, 182199.75]
  })
  for (const entity of ['DepartmentSummary', 'MonthlySummary']) {
    const rows = await read(entity)
    const sum = field => Math.round(rows.reduce((s, r) => s + Number(r[field]), 0) * 100) / 100
    assert.equal(sum('requests'), 10, entity)
    assert.equal(sum('requestedAmount'), 615307.1, entity)
    assert.equal(sum('approvedAmount'), 290819.35, entity)
  }
  assert.deepEqual((await read('MonthlySummary')).map(r => r.month).sort(),
    ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
})

test('password hashes never leave the server', async () => {
  const list = await admin.get(`${A}/Users`)
  assert.equal(list.body.value.length, 9)
  assert.ok(!/passwordHash|scrypt/.test(JSON.stringify(list.body)))
  assert.ok(!(await admin.get(`${A}/$metadata`)).body.includes('passwordHash'))
  assert.equal((await admin.get(`${A}/Users?$select=passwordHash`)).status, 400)
  assert.ok((await admin.get(`${A}/Users?$filter=startswith(passwordHash,'s')`)).status >= 400)
})

test('a new user can sign in, and bad data is refused', async () => {
  const create = data => admin.post(`${A}/createUser`, { ...newUser, ...data })
  for (const bad of [
    { password: 'short' }, { email: 'not-an-email' }, { role: 'BOSS' }, { department_code: 'NOPE' }, { fullName: '' }
  ]) assert.equal((await create(bad)).status, 400, JSON.stringify(bad))

  const { status, body } = await create({})
  assert.equal(status, 200, JSON.stringify(body))
  assert.equal(body.email, 'test.person@procureflow.example')
  assert.equal((await tryLogin(newUser.email, PASSWORD)).status, 200)
  assert.equal((await create({})).status, 409, 'same email again')
})

test('deactivating a user or changing the password ends their sessions', async () => {
  const kavya = await signIn('kavya.nair')
  assert.equal((await admin.patch(user(3), { active: false })).status, 200)
  assert.equal((await kavya.get('/odata/v4/employee/Requisitions')).status, 401)
  assert.equal((await tryLogin(mail('kavya.nair'), DEMO_PASSWORD)).status, 401)

  const farhan = await signIn('farhan.ali')
  assert.equal((await admin.post(`${user(4)}/AdminService.setPassword`, { password: 'short' })).status, 400)
  const changed = await admin.post(`${user(4)}/AdminService.setPassword`, { password: PASSWORD })
  assert.equal(changed.status, 204)
  assert.match(changed.headers.get('sap-messages'), /new password is set/, 'the admin gets a confirmation')
  assert.equal((await farhan.get('/auth/me')).status, 401)
  assert.equal((await tryLogin(mail('farhan.ali'), DEMO_PASSWORD)).status, 401)
  assert.equal((await tryLogin(mail('farhan.ali'), PASSWORD)).status, 200)
})

test('user changes are checked', async () => {
  assert.equal((await admin.patch(user(1), { role: 'BOSS' })).status, 400)
  assert.equal((await admin.patch(user(1), { department_code: 'NOPE' })).status, 400)
  assert.equal((await admin.patch(user(1), { email: mail('rohan.mehta') })).status, 409)
  assert.equal((await admin.patch(user(1), { fullName: '' })).status, 400)
  assert.equal((await admin.patch(user(8), { active: false })).status, 409, 'own account')
  assert.equal((await admin.patch(user(8), { role: 'EMPLOYEE' })).status, 409, 'own role')
  assert.equal((await admin.patch(user(99), { fullName: 'Ghost' })).status, 404)
  assert.equal((await admin.delete(user(1))).status, 405)
  assert.equal((await admin.post(`${A}/Users`, { fullName: 'X', IsActiveEntity: true })).status, 405)
})

test('departments can be maintained, but not removed while in use', async () => {
  assert.equal((await admin.post(`${A}/Departments`, { code: 'OPS', name: 'Operations', IsActiveEntity: true })).status, 201)
  assert.equal((await admin.patch(`${A}/Departments(code='OPS',IsActiveEntity=true)`, { name: 'Facilities' })).status, 200)
  assert.equal((await admin.delete(`${A}/Departments(code='OPS',IsActiveEntity=true)`)).status, 204)
  assert.equal((await admin.delete(`${A}/Departments(code='IT',IsActiveEntity=true)`)).status, 409)
})
