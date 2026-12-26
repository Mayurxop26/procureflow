// Checks the data model and sample data in a private in-memory database.
const { test, before } = require('node:test')
const assert = require('node:assert/strict')
const cds = require('@sap/cds')

const MISSING = '00000000-0000-4000-8000-000000000000'
const cents = value => Math.round(Number(value) * 100)
let db, E

before(async () => {
  cds.env.requires.db.credentials = { url: ':memory:' }
  const model = await cds.load('*')
  db = cds.db = await cds.connect.to('db')
  await cds.deploy(model).to(db)
  E = cds.entities('procureflow')
})

const sampleRequisition = () => db.run(SELECT.one.from(E.Requisitions).where({ status: 'DRAFT' }))
const newItem = requisition_ID => ({
  ID: cds.utils.uuid(), requisition_ID, productName: 'Test item', quantity: 3, unitPrice: 100.1
})

test('sample data is loaded into every table', async () => {
  const expected = {
    Departments: 3, Users: 9, Requisitions: 11, RequisitionItems: 19, Approvals: 7, ApprovalHistory: 28
  }
  for (const [name, count] of Object.entries(expected)) {
    assert.equal((await db.run(SELECT.from(E[name]))).length, count, name)
  }
})

test('requisition totals match their items', async () => {
  const items = await db.run(SELECT.from(E.RequisitionItems))
  for (const r of await db.run(SELECT.from(E.Requisitions))) {
    const own = items.filter(i => i.requisition_ID === r.ID)
    assert.ok(own.length > 0, `${r.requisitionNo} has items`)
    assert.equal(own.reduce((sum, i) => sum + cents(i.totalPrice), 0), cents(r.totalAmount), r.requisitionNo)
  }
})

test('history and approvals agree with each requisition status', async () => {
  const history = await db.run(SELECT.from(E.ApprovalHistory).orderBy('timestamp'))
  const approvals = await db.run(SELECT.from(E.Approvals))
  for (const r of await db.run(SELECT.from(E.Requisitions))) {
    const own = history.filter(h => h.requisition_ID === r.ID)
    own.forEach((h, i) => assert.equal(h.previousStatus, i ? own[i - 1].newStatus : null, r.requisitionNo))
    assert.equal(own.at(-1).newStatus, r.status, r.requisitionNo)

    const decision = approvals.find(a => a.requisition_ID === r.ID)
    const decided = ['APPROVED', 'REJECTED'].includes(r.status)
    assert.equal(decision?.decision, decided ? r.status : undefined, r.requisitionNo)
    if (r.status === 'REJECTED') assert.ok(decision.comments, 'rejection has a comment')
  }
})

test('decisions come from a manager of the same department', async () => {
  const users = new Map((await db.run(SELECT.from(E.Users))).map(u => [u.ID, u]))
  const requisitions = new Map((await db.run(SELECT.from(E.Requisitions))).map(r => [r.ID, r]))
  for (const a of await db.run(SELECT.from(E.Approvals))) {
    const manager = users.get(a.manager_ID)
    const employee = users.get(requisitions.get(a.requisition_ID).employee_ID)
    assert.equal(manager.role, 'MANAGER')
    assert.equal(manager.department_code, employee.department_code)
  }
})

test('passwords are stored only as unique salted hashes', async () => {
  const hashes = (await db.run(SELECT.from(E.Users))).map(u => u.passwordHash)
  hashes.forEach(h => assert.match(h, /^scrypt\$16384\$8\$1\$[\w+/=]+\$[\w+/=]+$/))
  assert.equal(new Set(hashes).size, hashes.length)
})

test('the database calculates the item total', async () => {
  const item = newItem((await sampleRequisition()).ID)
  await db.run(INSERT.into(E.RequisitionItems).entries(item))
  const saved = await db.run(SELECT.one.from(E.RequisitionItems).where({ ID: item.ID }))
  assert.equal(cents(saved.totalPrice), 30030)
  await db.run(DELETE.from(E.RequisitionItems).where({ ID: item.ID }))
})

test('an item cannot point to a missing requisition', async () => {
  const item = newItem(MISSING)
  await assert.rejects(db.tx(tx => tx.run(INSERT.into(E.RequisitionItems).entries(item))), /FOREIGN KEY|FK_CONSTRAINT/i)
  assert.equal(await db.run(SELECT.one.from(E.RequisitionItems).where({ ID: item.ID })) ?? null, null)
})

test('a user with requisitions cannot be deleted', async () => {
  const { employee_ID } = await sampleRequisition()
  await assert.rejects(db.tx(tx => tx.run(DELETE.from(E.Users).where({ ID: employee_ID }))), /FOREIGN KEY|FK_CONSTRAINT/i)
})

test('two users cannot share an email', async () => {
  const user = await db.run(SELECT.one.from(E.Users))
  await assert.rejects(
    db.tx(tx => tx.run(INSERT.into(E.Users).entries({ ...user, ID: cds.utils.uuid() }))), /UNIQUE/i)
})

test('a requisition cannot get two decisions at the same level', async () => {
  const approval = await db.run(SELECT.one.from(E.Approvals))
  await assert.rejects(
    db.tx(tx => tx.run(INSERT.into(E.Approvals).entries({ ...approval, ID: cds.utils.uuid() }))), /UNIQUE/i)
})

test('deleting a requisition also deletes its items', async () => {
  const ID = cds.utils.uuid()
  const { employee_ID } = await sampleRequisition()
  await db.run(INSERT.into(E.Requisitions).entries({
    ID, requisitionNo: 'PR-TEST', employee_ID, items: [newItem(ID)]
  }))
  assert.equal((await db.run(SELECT.from(E.RequisitionItems).where({ requisition_ID: ID }))).length, 1)
  await db.run(DELETE.from(E.Requisitions).where({ ID }))
  assert.equal((await db.run(SELECT.from(E.RequisitionItems).where({ requisition_ID: ID }))).length, 0)
})
