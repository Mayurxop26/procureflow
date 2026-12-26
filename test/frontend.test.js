// Do the screens and the services fit together? Runs the real browser code and checks what the screens refer to.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const cds = require('@sap/cds')
const { start, stop, signIn, call } = require('./helpers/server')
const browserFor = require('./helpers/ui5')

const APP = join(__dirname, '../app')
const ROLES = { employee: 'asha.verma', manager: 'priya.sharma', admin: 'arjun.rao' }
const SERVICES = { employee: 'EmployeeService', manager: 'ManagerService', admin: 'AdminService' }
const manifest = role => JSON.parse(readFileSync(join(APP, role, 'webapp/manifest.json'), 'utf8'))
const users = {}

before(async () => {
  await start()
  for (const [role, name] of Object.entries(ROLES)) users[role] = await signIn(name)
})
after(stop)

async function readPage(role, page) {
  const browser = browserFor(users[role], cds.server.url)
  const data = await browser.load(`procureflow/${role}/ext/${page}.controller`).prototype.read()
  assert.ok(browser.requests.length > 0)
  assert.deepEqual(browser.requests.filter(r => r.status !== 200), [])
  return data
}

test('the employee dashboard shows the right numbers', async () => {
  const d = await readPage('employee', 'Dashboard')
  assert.deepEqual([d.draft, d.pending, d.approved, d.rejected], [1, 1, 1, 1])
  assert.equal(d.approvedAmount, 147599)
  assert.equal(d.recent[0].requisitionNo, 'PR-2026-0011')
  assert.ok(d.decisions.every(x => x.requisition.requisitionNo && x.managerName))
})

test('the manager dashboard shows the right numbers', async () => {
  const d = await readPage('manager', 'Dashboard')
  assert.deepEqual([d.pending, d.approved, d.rejected].map(s => [s.requests, Number(s.amount)]),
    [[2, 87588], [2, 213549.75], [1, 167996]])
  assert.deepEqual(d.waiting.map(r => r.requisitionNo), ['PR-2026-0008', 'PR-2026-0009'], 'longest waiting first')
})

test('the admin dashboard and the reports show the right numbers', async () => {
  const d = await readPage('admin', 'Dashboard')
  assert.deepEqual([d.total, d.pending.requests, d.approved.requests, d.rejected.requests], [11, 3, 5, 2])
  assert.equal(d.approved.amount, 290819.35)
  assert.equal(d.waiting.length, 3)
  assert.equal(d.activity.length, 5)
  const reports = await readPage('admin', 'Reports')
  assert.equal(reports.months.length, 5)
  assert.equal(reports.departments[0].departmentName, 'Information Technology')
})

test('links on the dashboards open an existing request', async () => {
  for (const role of Object.keys(ROLES)) {
    const data = await readPage(role, 'Dashboard')
    const links = Object.values(data).flatMap(value => Array.isArray(value) ? value : []).map(r => r.target).filter(Boolean)
    assert.ok(links.length > 0, role)
    for (const link of new Set(links)) {
      assert.equal((await users[role].get(`/odata/v4/${role}/${link}`)).status, 200, `${role}: ${link}`)
    }
  }
})

test('the bell counts decisions for employees and waiting requests for managers', async () => {
  for (const [role, expected] of [['employee', '2'], ['manager', '2']]) {
    const browser = browserFor(users[role], cds.server.url)
    const { body: profile } = await users[role].get('/auth/me')
    const count = await new Promise(resolve => browser.load('procureflow/shared/notifications')({
      addDependent() {}, setShowNotifications() {}, attachNotificationsPressed() {}, setNotificationsNumber: resolve
    }, profile))
    assert.equal(count, expected, role)
  }
})

test('the bell shows comments with brackets and code as plain text', async () => {
  const comments = 'Use {budget} or "a: { <b>next</b> \\ time'
  const { body: { ID } } = await users.employee.post('/odata/v4/employee/Requisitions', {
    IsActiveEntity: true, description: 'Brackets', items: [{ productName: 'Pen', quantity: 1, unitPrice: 5 }]
  })
  await users.employee.post(`/odata/v4/employee/Requisitions(ID=${ID},IsActiveEntity=true)/EmployeeService.submit`, {})
  await users.manager.post(`/odata/v4/manager/Requisitions(${ID})/ManagerService.rejectRequest`, { comments })

  const browser = browserFor(users.employee, cds.server.url)
  let popover, press
  await new Promise(resolve => browser.load('procureflow/shared/notifications')({
    addDependent(control) { popover = control }, setShowNotifications() {},
    attachNotificationsPressed(handler) { press = handler }, setNotificationsNumber: resolve
  }, { ID: 'x', role: 'EMPLOYEE' }))
  press({ getParameter() {} })
  assert.equal(popover.settings.content[0].items[0].settings.description, comments)
})

test('an ended session sends the browser to the login page', async () => {
  const browser = browserFor({ cookie: 'none=1' }, cds.server.url)
  browser.load('procureflow/shared/api').getJSON('/odata/v4/employee/Requisitions')
  for (let i = 0; i < 100 && !browser.window.redirectedTo; i++) await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(browser.window.redirectedTo, '/?expired')
})

test('every app points to an existing service, entity, page and text file', async () => {
  for (const role of Object.keys(ROLES)) {
    const m = manifest(role)
    const { uri } = m['sap.app'].dataSources.mainService
    assert.equal((await users[role].get(`${uri}$metadata`)).status, 200, uri)
    for (const [name, { options: { settings } }] of Object.entries(m['sap.ui5'].routing.targets)) {
      assert.ok(cds.model.definitions[SERVICES[role] + settings.contextPath.replace('/', '.')], `${role} ${name}`)
      const files = []
      if (settings.viewName) files.push(`${settings.viewName.replace(`procureflow.${role}.`, '').replaceAll('.', '/')}.view.xml`)
      if (settings.enhanceI18n) files.push(settings.enhanceI18n)
      for (const file of files) assert.ok(existsSync(join(APP, role, 'webapp', file)), `${role} ${file}`)
    }
  }
})

test('every field, section and button on the generated screens exists in the service', () => {
  let checked = 0
  const resolve = (entity, path) => path.split(/[./]/).reduce((at, step) => {
    const element = (at?._target ?? at)?.elements?.[step]
    return element
  }, entity)
  const problems = []
  function walk(entity, value, where) {
    if (Array.isArray(value)) return value.forEach(v => walk(entity, v, where))
    if (!value || typeof value !== 'object') return
    if (typeof value['='] === 'string') {
      checked++
      if (!resolve(entity, value['='])) problems.push(`${where}: field ${value['=']}`)
      return
    }
    for (const [key, v] of Object.entries(value)) {
      if (key === 'Action') {
        checked++
        const name = v.split(/[./]/).at(-1)
        if (!entity.actions?.[name] && !cds.model.definitions[`${v.split('.')[0]}.${name}`]) problems.push(`${where}: action ${v}`)
      } else if (key === 'Target' && typeof v === 'string') {
        checked++
        const [path, annotation] = v.split(/\/?@/)
        const target = path ? resolve(entity, path)?._target : entity
        const found = target && Object.keys(target).some(k => k === `@${annotation}` || k.startsWith(`@${annotation}.`))
        if (!found) problems.push(`${where}: section ${v}`)
      } else walk(entity, v, where)
    }
  }
  for (const entity of cds.reflect(cds.model).each('entity')) {
    if (!Object.values(SERVICES).some(service => entity.name.startsWith(`${service}.`))) continue
    for (const key in entity) if (key.startsWith('@UI.')) walk(entity, { [key]: entity[key] }, `${entity.name} ${key}`)
    for (const element of Object.values(entity.elements)) {
      walk(entity, element['@Common.Text'], `${entity.name}.${element.name} text`)
    }
  }
  assert.deepEqual(problems, [])
  assert.ok(checked > 100, `only ${checked} references checked`)
})

test('the server delivers the app, but never its source, data or settings', async () => {
  for (const path of ['/', '/home.html', '/shared/shell.js', '/admin/webapp/manifest.json']) {
    assert.equal((await call('GET', path)).status, 200, path)
  }
  for (const path of ['/db.sqlite', '/package.json', '/srv/server.js', '/test/data/README.md', '/..%2fpackage.json', '/shared/..%2f..%2fdb.sqlite']) {
    assert.ok((await call('GET', path)).status >= 400, path)
  }
})
