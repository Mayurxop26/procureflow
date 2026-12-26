// Unusual and invalid input: the answer must be a clear refusal or a correct result, never a server error.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const cds = require('@sap/cds')
const { start, stop, signIn } = require('./helpers/server')

const E = '/odata/v4/employee'
const M = '/odata/v4/manager'
const A = '/odata/v4/admin'
let asha, priya, admin

before(async () => {
  await start()
  ;[asha, priya, admin] = await Promise.all(['asha.verma', 'priya.sharma', 'arjun.rao'].map(n => signIn(n)))
})
after(stop)

const pen = { productName: 'Pen', quantity: 1, unitPrice: 10 }
const create = data => asha.post(`${E}/Requisitions`, { IsActiveEntity: true, description: 'Test', items: [pen], ...data })
const count = async () => Number((await asha.get(`${E}/Requisitions/$count`)).body)
async function submitted(data) {
  const { body: { ID } } = await create(data)
  const { status } = await asha.post(`${E}/Requisitions(ID=${ID},IsActiveEntity=true)/EmployeeService.submit`, {})
  assert.equal(status, 200)
  return ID
}
const decide = (ID, action, body) => priya.post(`${M}/Requisitions(${ID})/ManagerService.${action}`, body)

/** Runs each case and expects its status. */
async function expectStatus(cases, send) {
  for (const [name, data, expected] of cases) {
    const { status, body } = await send(data)
    assert.equal(status, expected, `${name}: ${status} ${JSON.stringify(body)?.slice(0, 200)}`)
    if (status >= 400) assert.ok(!/constraint|sqlite/i.test(JSON.stringify(body)), `${name} shows database details`)
  }
}

test('wrong request data is refused and nothing is saved', async () => {
  const before = await count()
  const item = change => ({ items: [{ ...pen, ...change }] })
  await expectStatus([
    ['purpose as number', { description: 123 }, 400],
    ['unknown field', { discount: 50 }, 400],
    ['items as object', { items: {} }, 400],
    ['blank product', item({ productName: '   ' }), 400],
    ['no product', item({ productName: null }), 400],
    ['quantity as text', item({ quantity: '2' }), 400],
    ['quantity missing', item({ quantity: null }), 400],
    ['price with three decimals as text', item({ unitPrice: '10.999' }), 400],
    ['price too high', item({ unitPrice: 10000000 }), 400],
    ['one bad item among good ones', { items: [pen, { ...pen, quantity: 0 }] }, 400],
    ['101 items', { items: Array(101).fill(pen) }, 400],
    ['invalid ID', { ID: 'zzz' }, 400],
    ['ID of an existing request', { ID: 'b0000000-0000-4000-8000-000000000005' }, 409],
    ['ID of someone else\'s request', { ID: 'b0000000-0000-4000-8000-000000000008' }, 409]
  ], create)
  assert.equal(await count(), before)
})

test('allowed extremes give exact results', async () => {
  const largest = { productName: 'x'.repeat(150), quantity: 10000, unitPrice: 9999999.99 }
  const { status, body } = await create({ description: 'x'.repeat(500), items: Array(100).fill(largest) })
  assert.equal(status, 201)
  assert.equal(body.totalAmount, '9999999990000.00')

  const cents = await create({ items: Array(100).fill({ ...pen, quantity: 3, unitPrice: 0.1 }) })
  assert.equal(cents.body.totalAmount, '30.00', 'no rounding errors')

  const text = 'नमस्ते 🖥️ <b>"&\' é'
  const special = await create({ description: text, items: [{ ...pen, productName: text }] })
  assert.deepEqual([special.body.description, special.body.items[0].productName], [text, text])
})

test('many requests at the same time all get their own number', async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => create()))
  assert.deepEqual([...new Set(results.map(r => r.status))], [201])
  assert.equal(new Set(results.map(r => r.body.requisitionNo)).size, 20)
})

test('decision comments are checked', async () => {
  const ID = await submitted()
  await expectStatus([
    ['blank', { comments: ' \n\t ' }, 400], ['number', { comments: 5 }, 400],
    ['too long', { comments: 'x'.repeat(501) }, 400], ['unknown field', { comments: 'No', level: 2 }, 400]
  ], body => decide(ID, 'rejectRequest', body))
  await expectStatus([['missing request', cds.utils.uuid(), 404], ['invalid ID', 'zzz', 404]], id => decide(id, 'approveRequest', {}))
  assert.equal((await decide(ID, 'approveRequest', { comments: '  Fine  ' })).status, 200)
  const { value } = (await asha.get(`${E}/Approvals?$filter=requisition_ID eq ${ID}`)).body
  assert.equal(value[0].comments, 'Fine', 'spaces around a comment are removed')
  assert.equal((await decide(ID, 'rejectRequest', { comments: 'Changed my mind' })).status, 409, 'a decision is final')
})

test('user data is checked', async () => {
  const user = `${A}/Users(ID=a0000000-0000-4000-8000-000000000002,IsActiveEntity=true)`
  await expectStatus([
    ['blank name', { fullName: '  ' }, 400], ['long name', { fullName: 'x'.repeat(101) }, 400],
    ['unknown role', { role: 'BOSS' }, 400], ['unknown department', { department_code: 'NO' }, 400],
    ['password hash', { passwordHash: 'x' }, 400], ['active empty', { active: null }, 400],
    ['email in use', { email: 'PRIYA.SHARMA@procureflow.example' }, 409], ['email with code', { email: '<b>@x.example' }, 400]
  ], data => admin.patch(user, data))
  assert.equal((await admin.get(user)).body.fullName, 'Rohan Mehta')
})

test('department codes are checked', async () => {
  await expectStatus([
    ['empty', { code: '', name: 'X' }, 400], ['small letters', { code: 'it', name: 'X' }, 400],
    ['special characters', { code: 'A B/C', name: 'X' }, 400], ['too long', { code: 'X'.repeat(11), name: 'X' }, 400],
    ['blank name', { code: 'NN', name: '  ' }, 400], ['already used', { code: 'IT', name: 'X' }, 409],
    ['good', { code: 'OPS2', name: 'Operations' }, 201]
  ], data => admin.post(`${A}/Departments`, { IsActiveEntity: true, ...data }))
})

test('broken calls get an error answer and the server keeps running', async () => {
  const raw = (body, type = 'application/json') => fetch(`${cds.server.url}${E}/Requisitions`, {
    method: 'POST', headers: { cookie: asha.cookie, 'content-type': type }, body
  })
  assert.equal((await raw('{broken')).status, 400)
  assert.equal((await raw(JSON.stringify({ description: 'x'.repeat(3e6) }))).status, 413)
  for (const query of ['$filter=foo eq 1', '$filter=((', '$orderby=nothing', '$select=nothing', '$expand=nothing', '$top=abc']) {
    assert.equal((await asha.get(`${E}/Requisitions?${query}`)).status, 400, query)
  }
  assert.equal((await asha.get('/auth/me')).status, 200)
})
