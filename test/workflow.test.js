const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { start, stop, signIn } = require('./helpers/server')

const E = '/odata/v4/employee'
const M = '/odata/v4/manager'
const A = '/odata/v4/admin'
const active = ID => `${E}/Requisitions(ID=${ID},IsActiveEntity=true)`
const draft = ID => `${E}/Requisitions(ID=${ID},IsActiveEntity=false)`
const forManager = ID => `${M}/Requisitions(${ID})`

let asha, rohan, kavya, priya, daniel, admin

before(async () => {
  await start()
  ;[asha, rohan, kavya, priya, daniel, admin] = await Promise.all(
    ['asha.verma', 'rohan.mehta', 'kavya.nair', 'priya.sharma', 'daniel.thomas', 'arjun.rao'].map(n => signIn(n)))
})
after(stop)

const chair = { productName: 'Chair', quantity: 3, unitPrice: 100.1 }
const lamp = { productName: 'Lamp', quantity: 1, unitPrice: 49.99 }

const create = (user, data) => user.post(`${E}/Requisitions`, { IsActiveEntity: true, ...data })
async function created(user, data = { description: 'Office furniture', items: [chair, lamp] }) {
  const { status, body } = await create(user, data)
  assert.equal(status, 201, JSON.stringify(body))
  return body
}
const submit = (user, ID) => user.post(`${active(ID)}/EmployeeService.submit`, {})
async function submitted(user) {
  const { ID } = await created(user)
  const { status, body } = await submit(user, ID)
  assert.equal(status, 200, JSON.stringify(body))
  return ID
}
const approve = (user, ID, comments) => user.post(`${forManager(ID)}/ManagerService.approveRequest`, { comments })
const reject = (user, ID, comments) => user.post(`${forManager(ID)}/ManagerService.rejectRequest`, { comments })
const history = async ID =>
  (await admin.get(`${A}/ApprovalHistory?$filter=requisition_ID eq ${ID}&$orderby=timestamp`)).body.value
const total = async (user, ID) => Number((await user.get(active(ID))).body.totalAmount)

test('creating a request sets number, owner, status and total on the server', async () => {
  const r = await created(asha, {
    description: 'Office furniture', items: [chair, lamp],
    totalAmount: 1, status: 'APPROVED', requisitionNo: 'HACK', employee_ID: 'a0000000-0000-4000-8000-000000000003'
  })
  assert.match(r.requisitionNo, /^PR-\d{4}-\d{4,}$/)
  assert.equal(r.status, 'DRAFT')
  assert.equal(r.employee_ID, 'a0000000-0000-4000-8000-000000000001')
  assert.equal(await total(asha, r.ID), 350.29)
  assert.deepEqual((await history(r.ID)).map(h => h.action), ['CREATE'])
})

test('request numbers are unique and increase', async () => {
  const numbers = (await Promise.all([1, 2, 3].map(() => created(asha)))).map(r => r.requisitionNo)
  assert.equal(new Set(numbers).size, 3)
})

test('the Fiori edit-draft flow works for creating and changing a request', async () => {
  const { status, body: { ID } } = await asha.post(`${E}/Requisitions`, {})
  assert.equal(status, 201)
  await asha.patch(draft(ID), { description: 'Made in Fiori' })
  const item = await asha.post(`${draft(ID)}/items`, chair)
  assert.equal(item.status, 201, JSON.stringify(item.body))
  assert.equal(Number((await asha.get(draft(ID))).body.totalAmount), 300.3, 'live total')
  const second = (await asha.post(`${draft(ID)}/items`, lamp)).body
  assert.equal(Number((await asha.get(draft(ID))).body.totalAmount), 350.29, 'live total after adding')
  const removed = await asha.delete(`${E}/RequisitionItems(ID=${second.ID},IsActiveEntity=false)`)
  assert.equal(removed.status, 204, JSON.stringify(removed.body))
  assert.equal(Number((await asha.get(draft(ID))).body.totalAmount), 300.3, 'live total after removing')
  assert.equal((await rohan.get(draft(ID))).status, 404, 'drafts are private')
  const saved = await asha.post(`${draft(ID)}/EmployeeService.draftActivate`, {})
  assert.ok([200, 201].includes(saved.status), JSON.stringify(saved.body))
  assert.equal(await total(asha, ID), 300.3)

  assert.ok((await asha.post(`${active(ID)}/EmployeeService.draftEdit`, {})).status < 300)
  await asha.post(`${draft(ID)}/items`, lamp)
  const changed = await asha.post(`${draft(ID)}/EmployeeService.draftActivate`, {})
  assert.equal(changed.status, 200, JSON.stringify(changed.body))
  assert.equal(await total(asha, ID), 350.29)

  assert.ok((await asha.post(`${active(ID)}/EmployeeService.draftEdit`, {})).status < 300)
  assert.equal((await asha.delete(draft(ID))).status, 204, 'unsaved changes can be discarded')
  assert.equal(await total(asha, ID), 350.29)
})

test('invalid items are rejected', async () => {
  const bad = [
    { ...chair, quantity: 0 }, { ...chair, quantity: -1 }, { ...chair, quantity: 1.5 }, { ...chair, quantity: 10001 },
    { ...chair, unitPrice: 0 }, { ...chair, unitPrice: -5 }, { ...chair, unitPrice: 'abc' }, { ...chair, unitPrice: 1.234 },
    { ...chair, productName: '' }, { ...chair, productName: 'x'.repeat(151) }, { quantity: 1, unitPrice: 1 }
  ]
  for (const item of bad) {
    const { status } = await create(asha, { description: 'Bad item', items: [item] })
    assert.equal(status, 400, JSON.stringify(item).slice(0, 80))
  }
  assert.equal((await create(asha, { description: 'x'.repeat(501), items: [chair] })).status, 400)
})

test('an unfinished request can be saved but not submitted', async () => {
  const noItems = await created(asha, { description: 'No items yet' })
  assert.equal((await submit(asha, noItems.ID)).status, 400)
  const noPurpose = await created(asha, { description: '  ', items: [chair] })
  assert.equal((await submit(asha, noPurpose.ID)).status, 400)
  assert.equal((await history(noPurpose.ID)).length, 1, 'a failed submit leaves no trace')
})

test('employees cannot see or touch each other\'s requests', async () => {
  const { ID } = await created(asha)
  assert.equal((await rohan.get(active(ID))).status, 404)
  assert.ok([403, 404].includes((await submit(rohan, ID)).status))
  assert.ok([403, 404].includes((await rohan.patch(active(ID), { description: 'Mine now' })).status))
  assert.ok([403, 404].includes((await rohan.post(`${active(ID)}/EmployeeService.draftEdit`, {})).status))
  assert.equal((await asha.get(active(ID))).body.description, 'Office furniture')

  for (const entity of ['Requisitions', 'RequisitionItems', 'Approvals', 'ApprovalHistory']) {
    const mine = (await rohan.get(`${E}/${entity}`)).body.value
    const other = (await asha.get(`${E}/${entity}`)).body.value
    assert.ok(mine.length && other.length, entity)
    assert.ok(!mine.some(m => other.some(o => o.ID === m.ID)), entity)
  }
})

test('a submitted request is locked', async () => {
  const ID = await submitted(asha)
  assert.equal((await submit(asha, ID)).status, 409)
  assert.equal((await asha.patch(active(ID), { description: 'Changed' })).status, 409)
  assert.equal((await asha.post(`${active(ID)}/EmployeeService.draftEdit`, {})).status, 409)
  const item = (await asha.get(`${active(ID)}/items`)).body.value[0]
  const itemPath = `${E}/RequisitionItems(ID=${item.ID},IsActiveEntity=true)`
  assert.ok((await asha.patch(itemPath, { quantity: 99 })).status >= 400)
  assert.ok((await asha.delete(itemPath)).status >= 400)
  assert.ok((await asha.post(`${active(ID)}/items`, lamp)).status >= 400)
  assert.equal(await total(asha, ID), 350.29)
})

test('an open edit cannot overwrite a request submitted meanwhile', async () => {
  const { ID } = await created(asha)
  await asha.post(`${active(ID)}/EmployeeService.draftEdit`, {})
  await asha.patch(draft(ID), { description: 'Sneaky change' })
  const { status } = await submit(asha, ID)
  const activate = await asha.post(`${draft(ID)}/EmployeeService.draftActivate`, {})
  assert.ok(status === 409 || activate.status === 409, `${status} ${activate.status}`)
  const now = (await asha.get(active(ID))).body
  if (now.status !== 'DRAFT') assert.equal(now.description, 'Office furniture')
})

test('requests cannot be deleted', async () => {
  const { ID } = await created(asha)
  assert.equal((await asha.delete(active(ID))).status, 405)
})

test('a manager approves: status, decision and history are all saved', async () => {
  const ID = await submitted(asha)
  const { status, body } = await approve(priya, ID, 'Fine')
  assert.equal(status, 200, JSON.stringify(body))
  assert.equal(body.status, 'APPROVED')
  assert.equal(body.employeeName, 'Asha Verma')
  assert.equal((await asha.get(active(ID))).body.status, 'APPROVED')
  assert.deepEqual((await history(ID)).map(h => [h.previousStatus, h.newStatus, h.userName]), [
    [null, 'DRAFT', 'Asha Verma'],
    ['DRAFT', 'PENDING_APPROVAL', 'Asha Verma'],
    ['PENDING_APPROVAL', 'APPROVED', 'Priya Sharma']
  ])
})

test('a rejection needs a comment, which the employee can read', async () => {
  const ID = await submitted(asha)
  for (const comments of [undefined, '', '   ']) assert.equal((await reject(priya, ID, comments)).status, 400)
  assert.equal((await asha.get(active(ID))).body.status, 'PENDING_APPROVAL')
  assert.equal((await reject(priya, ID, 'Too expensive')).status, 200)
  const { value } = (await asha.get(`${E}/Approvals?$filter=requisition_ID eq ${ID}`)).body
  assert.deepEqual(value.map(a => [a.decision, a.comments, a.managerName]), [['REJECTED', 'Too expensive', 'Priya Sharma']])
})

test('a request is decided only once, even with simultaneous clicks', async () => {
  const ID = await submitted(asha)
  const results = await Promise.all([approve(priya, ID), reject(priya, ID, 'No'), approve(priya, ID)])
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409, 409])
  assert.equal((await history(ID)).length, 3)
})

test('managers cannot see or decide drafts or other departments', async () => {
  const pending = await submitted(asha)
  const { ID: unsent } = await created(asha)
  assert.ok([403, 404].includes((await approve(daniel, pending)).status))
  assert.equal((await daniel.get(forManager(pending))).status, 404)
  assert.ok([403, 404].includes((await approve(priya, unsent)).status))
  assert.equal((await priya.get(forManager(unsent))).status, 404)
  for (const entity of ['RequisitionItems', 'ApprovalHistory']) {
    const rows = (await priya.get(`${M}/${entity}`)).body.value
    assert.ok(rows.length && !rows.some(r => r.requisition_ID === unsent), entity)
    assert.ok(!(await daniel.get(`${M}/${entity}`)).body.value.some(r => r.requisition_ID === pending), entity)
  }
})

test('someone who became manager cannot approve their own old request', async () => {
  const ID = await submitted(kavya)
  const user = `${A}/Users(ID=a0000000-0000-4000-8000-000000000003,IsActiveEntity=true)`
  assert.equal((await admin.patch(user, { role: 'MANAGER' })).status, 200)
  assert.equal((await kavya.get(`${E}/Requisitions`)).status, 403, 'the new role applies at once')
  assert.equal((await approve(kavya, ID)).status, 403)
  assert.equal((await approve(daniel, ID)).status, 200)
})

test('nobody can change decisions, history or monitored requests', async () => {
  for (const [user, base] of [[asha, E], [priya, M], [admin, A]]) {
    for (const entity of ['ApprovalHistory', 'Approvals']) {
      const { ID } = (await user.get(`${base}/${entity}?$top=1`)).body.value[0]
      const responses = [
        await user.post(`${base}/${entity}`, { ID }),
        await user.patch(`${base}/${entity}(${ID})`, { comments: 'x' }),
        await user.delete(`${base}/${entity}(${ID})`)
      ]
      for (const { status } of responses) assert.ok([403, 404, 405].includes(status), `${base}/${entity} ${status}`)
    }
  }
  const { ID } = (await admin.get(`${A}/Requisitions?$top=1`)).body.value[0]
  assert.equal((await admin.patch(`${A}/Requisitions(${ID})`, { status: 'APPROVED' })).status, 405)
})
