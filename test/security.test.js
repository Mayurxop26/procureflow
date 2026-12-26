// Tries what each role must not be able to do, and what a dishonest user might attempt.
const { test, before, after, mock } = require('node:test')
const assert = require('node:assert/strict')
const cds = require('@sap/cds')
const { start, stop, signIn, call, tryLogin, mail, DEMO_PASSWORD } = require('./helpers/server')

const SERVICES = { employee: 'EmployeeService', manager: 'ManagerService', admin: 'AdminService' }
const NAMES = { employee: 'asha.verma', manager: 'priya.sharma', admin: 'arjun.rao' }
const MISSING = 'f0000000-0000-4000-8000-000000000000'
const users = {}

before(async () => {
  await start()
  for (const [role, name] of Object.entries(NAMES)) users[role] = await signIn(name)
})
after(stop)

const entitiesOf = role => Object.values(cds.model.definitions)
  .filter(d => d.kind === 'entity' && d.name.startsWith(`${SERVICES[role]}.`) && d.name.split('.').length === 2)
  .filter(d => !d['@cds.api.ignore'] && !d.name.endsWith('.DraftAdministrativeData'))
  .map(d => ({ name: d.name.split('.')[1], definition: d }))
const keyOf = definition => definition['@odata.draft.enabled'] || definition.elements.IsActiveEntity
  ? `(${definition.elements.code ? 'code' : 'ID'}='${MISSING}',IsActiveEntity=true)`.replace(/ID='(.+?)'/, 'ID=$1')
  : `(${MISSING})`

test('every address of a service is closed to other roles and to visitors', async () => {
  let checked = 0
  for (const role of Object.keys(SERVICES)) {
    const paths = entitiesOf(role).flatMap(({ name, definition }) => [
      ['GET', name], ['POST', name], ['GET', `${name}/$count`], ['PATCH', name + keyOf(definition)], ['DELETE', name + keyOf(definition)],
      ...Object.keys(definition.actions ?? {}).map(action => ['POST', `${name}${keyOf(definition)}/${SERVICES[role]}.${action}`])
    ])
    paths.push(['GET', ''], ['GET', '$metadata'])
    if (role === 'admin') paths.push(['POST', 'createUser'])
    for (const [method, path] of paths) {
      const url = `/odata/v4/${role}/${path}`
      const body = method === 'GET' || method === 'DELETE' ? undefined : {}
      for (const other of Object.keys(SERVICES).filter(r => r !== role)) {
        assert.equal((await call(method, url, { cookie: users[other].cookie, body })).status, 403, `${other}: ${method} ${url}`)
        checked++
      }
      assert.equal((await call(method, url, { body })).status, 401, `visitor: ${method} ${url}`)
    }
  }
  assert.ok(checked > 100, `only ${checked} combinations checked`)
})

test('read-only lists refuse changes, even from the right role', async () => {
  const writable = { employee: ['Requisitions', 'RequisitionItems'], manager: [], admin: ['Users', 'Departments'] }
  for (const role of Object.keys(SERVICES)) {
    for (const { name, definition } of entitiesOf(role).filter(e => !writable[role].includes(e.name))) {
      for (const [method, path] of [['post', name], ['patch', name + keyOf(definition)], ['delete', name + keyOf(definition)]]) {
        const { status } = await users[role][method](`/odata/v4/${role}/${path}`, method === 'delete' ? undefined : {})
        assert.ok([400, 403, 404, 405].includes(status), `${role}: ${method} ${path} gave ${status}`)
      }
    }
  }
})

test('no query can reach a password hash, not even through links', async () => {
  const attempts = {
    employee: [
      'Requisitions?$select=employee/passwordHash', "Requisitions?$filter=startswith(employee/passwordHash,'s')",
      'Requisitions?$orderby=employee/passwordHash', 'Approvals?$select=manager/passwordHash',
      "Approvals?$filter=startswith(manager/passwordHash,'s')", 'ApprovalHistory?$select=user/passwordHash',
      'ApprovalHistory?$orderby=user/passwordHash', 'RequisitionItems?$select=requisition/employee/passwordHash',
      "Requisitions?$expand=approvals($filter=startswith(manager/passwordHash,'s'))",
      'Requisitions(ID=b0000000-0000-4000-8000-000000000001,IsActiveEntity=true)?$select=employee/passwordHash',
      'Requisitions(ID=b0000000-0000-4000-8000-000000000001,IsActiveEntity=true)/employee/passwordHash'
    ],
    manager: [
      'Requisitions?$select=employee/passwordHash', "Requisitions?$filter=contains(employee/passwordHash,'a')",
      "Requisitions?$filter=approvals/any(a:startswith(a/manager/passwordHash,'s'))",
      'Requisitions?$apply=groupby((employee/passwordHash))', 'Approvals?$select=manager/passwordHash',
      'Requisitions(b0000000-0000-4000-8000-000000000001)/employee/passwordHash'
    ],
    admin: [
      'Users?$select=passwordHash', "Users?$filter=startswith(passwordHash,'s')", 'Users?$orderby=passwordHash',
      'Requisitions?$select=employee/passwordHash', 'Requisitions?$expand=employee($select=passwordHash)'
    ]
  }
  for (const [role, paths] of Object.entries(attempts)) {
    for (const path of paths) {
      const { status, body } = await users[role].get(`/odata/v4/${role}/${path}`)
      assert.ok(status === 400 || status === 404, `${role}: ${path} gave ${status}`)
      assert.ok(!JSON.stringify(body).includes('scrypt$'), `${role}: ${path}`)
    }
  }
})

test('a request cannot be reached by guessing links to other people\'s data', async () => {
  const rohans = 'b0000000-0000-4000-8000-000000000008'
  const item = (await users.admin.get(`/odata/v4/admin/RequisitionItems?$filter=requisition_ID eq ${rohans}`)).body.value[0].ID
  for (const path of [
    `Requisitions(ID=${rohans},IsActiveEntity=true)`, `Requisitions(ID=${rohans},IsActiveEntity=true)/items`,
    `RequisitionItems(ID=${item},IsActiveEntity=true)`, `RequisitionItems(ID=${item},IsActiveEntity=true)/requisition`
  ]) {
    const { status, body } = await users.employee.get(`/odata/v4/employee/${path}`)
    assert.ok(status === 404 || (status === 200 && body.value?.length === 0), `${path} gave ${status}`)
  }
  const filtered = await users.employee.get(`/odata/v4/employee/Requisitions?$filter=ID eq ${rohans} or true`)
  assert.ok(!(filtered.body.value ?? []).some(r => r.ID === rohans))
})

test('text that looks like database commands is stored as plain text', async () => {
  const description = "'); DROP TABLE procureflow_Users; -- \" OR 1=1"
  const { status, body } = await users.employee.post('/odata/v4/employee/Requisitions', { IsActiveEntity: true, description })
  assert.equal(status, 201)
  assert.equal(body.description, description)
  const found = await users.employee.get(`/odata/v4/employee/Requisitions?$filter=description eq '${encodeURIComponent(description.replace("'", "''"))}'`)
  assert.equal(found.body.value.length, 1)
  assert.equal((await tryLogin("' OR 1=1 --", 'whatever-password')).status, 401)
  assert.ok((await users.admin.get('/odata/v4/admin/Users/$count')).body >= 9)
})

test('invented or changed session cookies are worthless', async () => {
  const { cookie } = users.admin
  for (const fake of [cookie.slice(0, -1), `${cookie}x`, 'procureflow_session=', 'procureflow_session=admin', 'procureflow_session=../../x']) {
    assert.equal((await call('GET', '/auth/me', { cookie: fake })).status, 401, 'changed cookie accepted')
  }
  const basic = `Basic ${Buffer.from(`${mail('arjun.rao')}:${DEMO_PASSWORD}`).toString('base64')}`
  assert.equal((await call('GET', '/odata/v4/admin/Users', { headers: { authorization: basic } })).status, 401)
})

test('signing in again replaces the old session', async () => {
  const first = await signIn('meera.iyer')
  const second = await call('POST', '/auth/login', { cookie: first.cookie, body: { email: mail('meera.iyer'), password: DEMO_PASSWORD } })
  assert.equal(second.status, 200)
  assert.equal((await first.get('/auth/me')).status, 401)
})

test('sessions end after 8 hours and a locked login opens after 15 minutes', () => {
  const sessions = require('../srv/auth/sessions')
  const limiter = require('../srv/auth/login-limiter')
  mock.timers.enable({ apis: ['Date'], now: Date.now() })
  try {
    const token = sessions.createSession('someone')
    for (let i = 0; i < 5; i++) limiter.addFailure('key')
    assert.equal(limiter.isLocked('key'), true)
    mock.timers.tick(15 * 60 * 1000 + 1)
    assert.equal(limiter.isLocked('key'), false)
    mock.timers.tick(7.7 * 60 * 60 * 1000)
    assert.equal(sessions.findSession(token), 'someone')
    mock.timers.tick(10 * 60 * 1000)
    assert.equal(sessions.findSession(token), undefined)
  } finally { mock.timers.reset() }
})

test('pages carry protective headers and allow no other website', async () => {
  for (const path of ['/', '/home.html', '/auth/me', '/odata/v4/employee/Requisitions']) {
    const { headers } = await call('GET', path, { headers: { origin: 'https://evil.example' } })
    assert.equal(headers.get('x-frame-options'), 'DENY', path)
    assert.equal(headers.get('x-content-type-options'), 'nosniff', path)
    assert.equal(headers.get('access-control-allow-origin'), null, path)
    assert.equal(headers.get('x-powered-by'), null, path)
  }
})

// These change users, so they run last.
test('a manager who moves or loses the role loses access at once', async () => {
  const pending = '/odata/v4/manager/Requisitions(b0000000-0000-4000-8000-000000000008)'
  const priya = '/odata/v4/admin/Users(ID=a0000000-0000-4000-8000-000000000005,IsActiveEntity=true)'
  assert.equal((await users.manager.get(pending)).status, 200)
  await users.admin.patch(priya, { department_code: 'HR' })
  assert.equal((await users.manager.get(pending)).status, 404)
  assert.equal((await users.manager.post(`${pending}/ManagerService.approveRequest`, {})).status, 404)
  await users.admin.patch(priya, { department_code: 'IT', role: 'EMPLOYEE' })
  assert.equal((await users.manager.post(`${pending}/ManagerService.approveRequest`, {})).status, 403)
})
