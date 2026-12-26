// The whole chain on a real database file: HTTP batch calls as SAPUI5 sends them, the server, and SQLite.
// The file is read through a second, independent connection, so the service cannot hide a mistake.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn, execFile } = require('node:child_process')
const { mkdtempSync, rmSync, readFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { promisify } = require('node:util')
const { DatabaseSync } = require('node:sqlite')

const ROOT = join(__dirname, '..')
const PASSWORD = readFileSync(join(__dirname, 'data/README.md'), 'utf8').match(/demo password: `(.+?)`/)[1]
const folder = mkdtempSync(join(tmpdir(), 'procureflow-'))
const file = join(folder, 'test.sqlite')
const requisition = n => `b0000000-0000-4000-8000-${String(n).padStart(12, '0')}`

let server, url, db

async function startServer() {
  server = spawn(process.execPath, ['node_modules/@sap/cds/bin/serve.js'], {
    cwd: ROOT, env: { ...process.env, PORT: '0', cds_requires_db_credentials_url: file }
  })
  let output = ''
  url = await new Promise((resolve, reject) => {
    const read = chunk => {
      output += chunk
      const found = output.match(/http:\/\/localhost:\d+/)
      if (found) resolve(found[0])
    }
    server.stdout.on('data', read)
    server.stderr.on('data', read)
    server.once('exit', code => reject(new Error(`Server stopped with ${code}:\n${output}`)))
  })
}

/** Ends the process at once, without a clean shutdown. */
async function killServer() {
  const ended = new Promise(resolve => server.once('exit', resolve))
  server.kill('SIGKILL')
  await ended
}

before(async () => {
  await promisify(execFile)(process.execPath, ['node_modules/@sap/cds-dk/bin/cds.js', 'deploy', '--to', `sqlite:${file}`], { cwd: ROOT })
  await startServer()
  db = new DatabaseSync(file, { readOnly: true })
})
after(async () => {
  db?.close()
  if (server?.exitCode === null) await killServer()
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
})

async function signIn(name) {
  const response = await fetch(`${url}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${name}@procureflow.example`, password: PASSWORD })
  })
  assert.equal(response.status, 200)
  return response.headers.get('set-cookie').split(';')[0]
}

/** Sends a multipart batch like SAPUI5: changes share one change set, reads stand alone. */
async function batch(cookie, service, calls) {
  const part = ({ method, path, body }, id) => [
    'Content-Type: application/http', 'Content-Transfer-Encoding: binary', ...(id ? [`Content-ID: ${id}`] : []), '',
    `${method} ${path} HTTP/1.1`, 'Accept: application/json;IEEE754Compatible=true',
    'Content-Type: application/json;charset=UTF-8;IEEE754Compatible=true', '', body ? JSON.stringify(body) : '', ''
  ].join('\r\n')
  const changes = calls.filter(c => c.method !== 'GET')
  const parts = calls.filter(c => c.method === 'GET').map(c => part(c))
  if (changes.length) {
    parts.unshift(['Content-Type: multipart/mixed;boundary=changes', '',
      ...changes.flatMap((c, i) => ['--changes', part(c, `${i}.0`)]), '--changes--', ''].join('\r\n'))
  }
  const response = await fetch(`${url}/odata/v4/${service}/$batch`, {
    method: 'POST', headers: { cookie, 'content-type': 'multipart/mixed; boundary=batch', 'OData-Version': '4.0' },
    body: parts.map(p => `--batch\r\n${p}\r\n`).join('') + '--batch--\r\n'
  })
  assert.equal(response.status, 200)
  const text = await response.text()
  return text.split(/HTTP\/1\.1 /).slice(1).map(answer => {
    const json = answer.slice(answer.indexOf('\r\n\r\n')).match(/\{[\s\S]*\}/)
    return { status: Number(answer.slice(0, 3)), body: json ? JSON.parse(json[0]) : undefined }
  })
}
const one = async (cookie, service, method, path, body) => (await batch(cookie, service, [{ method, path, body }]))[0]

const row = (sql, ...values) => ({ ...db.prepare(sql).get(...values) })
const rows = (sql, ...values) => db.prepare(sql).all(...values).map(r => ({ ...r }))
const statusOf = ID => row('SELECT status FROM procureflow_Requisitions WHERE ID = ?', ID).status

/** Rules that must hold for all stored data, whatever happened before. */
function assertConsistent() {
  assert.equal(row('PRAGMA integrity_check').integrity_check, 'ok')
  assert.deepEqual(rows('PRAGMA foreign_key_check'), [], 'every link points to an existing row')
  assert.deepEqual(rows(`SELECT r.requisitionNo FROM procureflow_Requisitions r WHERE abs(r.totalAmount -
    (SELECT coalesce(sum(i.totalPrice), 0) FROM procureflow_RequisitionItems i WHERE i.requisition_ID = r.ID)) > 0.001`), [], 'totals match items')
  assert.deepEqual(rows(`SELECT r.requisitionNo FROM procureflow_Requisitions r WHERE r.status IS NOT
    (SELECT h.newStatus FROM procureflow_ApprovalHistory h WHERE h.requisition_ID = r.ID ORDER BY h.timestamp DESC LIMIT 1)`), [], 'status matches the last history entry')
  assert.deepEqual(rows(`SELECT r.requisitionNo FROM procureflow_Requisitions r WHERE
    (SELECT group_concat(a.decision) FROM procureflow_Approvals a WHERE a.requisition_ID = r.ID)
    IS NOT CASE WHEN r.status IN ('APPROVED', 'REJECTED') THEN r.status END`), [], 'status matches the decision')
}

test('a request travels from employee to manager to admin, and each step is in the database', async () => {
  const [asha, priya, arjun] = await Promise.all(['asha.verma', 'priya.sharma', 'arjun.rao'].map(signIn))

  // The "Create Request" screen
  const { body: { ID } } = await one(asha, 'employee', 'POST', 'Requisitions', {})
  const draft = `Requisitions(ID=${ID},IsActiveEntity=false)`
  const saved = `Requisitions(ID=${ID},IsActiveEntity=true)`
  const [described, item] = await batch(asha, 'employee', [
    { method: 'PATCH', path: draft, body: { description: 'Projector for training' } },
    { method: 'POST', path: `${draft}/items`, body: { productName: 'Projector', quantity: 2, unitPrice: '30000.55' } }
  ])
  assert.deepEqual([described.status, item.status], [200, 201])
  assert.deepEqual(rows('SELECT ID FROM procureflow_Requisitions WHERE ID = ?', ID), [], 'unsaved edits stay out of the real table')

  const [activated] = await batch(asha, 'employee', [{ method: 'POST', path: `${draft}/EmployeeService.draftActivate`, body: {} }])
  assert.ok([200, 201].includes(activated.status), JSON.stringify(activated.body))
  assert.deepEqual(row('SELECT status, totalAmount, employee_ID FROM procureflow_Requisitions WHERE ID = ?', ID),
    { status: 'DRAFT', totalAmount: 60001.1, employee_ID: 'a0000000-0000-4000-8000-000000000001' })
  assert.deepEqual(rows('SELECT ID FROM EmployeeService_Requisitions_drafts WHERE ID = ?', ID), [], 'the edit draft is gone')

  assert.equal((await one(asha, 'employee', 'POST', `${saved}/EmployeeService.submit`, {})).status, 200)
  assert.equal(statusOf(ID), 'PENDING_APPROVAL')

  // The approval inbox: the reads of the list page, in one batch
  const inbox = await batch(priya, 'manager', [{
    method: 'GET', path: "Requisitions?$count=true&$filter=status%20eq%20'PENDING_APPROVAL'&$orderby=createdAt" +
      '&$select=ID,createdAt,description,employeeName,requisitionNo,status,totalAmount&$expand=statusInfo($select=code,criticality,name)&$skip=0&$top=30'
  }, { method: 'GET', path: "Requisitions/$count?$filter=status%20eq%20'APPROVED'" }])
  assert.deepEqual(inbox.map(r => r.status), [200, 200])
  const entry = inbox[0].body.value.find(r => r.ID === ID)
  assert.equal(entry.totalAmount, '60001.10')
  assert.equal(entry.statusInfo.name, 'Pending approval')

  const refused = await one(priya, 'manager', 'POST', `Requisitions(${ID})/ManagerService.rejectRequest`, { comments: '' })
  assert.equal(refused.status, 400)
  assert.equal(statusOf(ID), 'PENDING_APPROVAL', 'a refused decision changes nothing')

  const approved = await one(priya, 'manager', 'POST', `Requisitions(${ID})/ManagerService.approveRequest`, { comments: 'Fine' })
  assert.equal(approved.status, 200)
  assert.deepEqual(row(`SELECT r.status, a.decision, a.comments, u.email FROM procureflow_Requisitions r
    JOIN procureflow_Approvals a ON a.requisition_ID = r.ID JOIN procureflow_Users u ON u.ID = a.manager_ID WHERE r.ID = ?`, ID),
    { status: 'APPROVED', decision: 'APPROVED', comments: 'Fine', email: 'priya.sharma@procureflow.example' })
  assert.deepEqual(rows('SELECT action, newStatus FROM procureflow_ApprovalHistory WHERE requisition_ID = ? ORDER BY timestamp', ID), [
    { action: 'CREATE', newStatus: 'DRAFT' }, { action: 'SUBMIT', newStatus: 'PENDING_APPROVAL' }, { action: 'APPROVE', newStatus: 'APPROVED' }
  ])

  // Employee and admin see the same result
  const seen = await one(asha, 'employee', 'GET', `${saved}?$expand=approvals($select=decision,comments,managerName)`)
  assert.deepEqual([seen.body.status, seen.body.approvals[0].comments], ['APPROVED', 'Fine'])
  const audit = await one(arjun, 'admin', 'GET', `ApprovalHistory?$filter=requisition_ID%20eq%20${ID}`)
  assert.equal(audit.body.value.length, 3)
  assertConsistent()
})

test('if one change in a batch fails, none of them is saved', async () => {
  const priya = await signIn('priya.sharma')
  const count = () => row('SELECT count(*) AS n FROM procureflow_ApprovalHistory').n
  const before = count()
  const answers = await batch(priya, 'manager', [
    { method: 'POST', path: `Requisitions(${requisition(8)})/ManagerService.approveRequest`, body: {} },
    { method: 'POST', path: `Requisitions(${requisition(9)})/ManagerService.rejectRequest`, body: { comments: '' } }
  ])
  assert.ok(answers.some(a => a.status === 400), JSON.stringify(answers))
  assert.deepEqual([statusOf(requisition(8)), statusOf(requisition(9)), count()], ['PENDING_APPROVAL', 'PENDING_APPROVAL', before])
  assertConsistent()
})

test('batches obey the same access rules as single calls', async () => {
  const send = (cookie, service) => fetch(`${url}/odata/v4/${service}/$batch`, {
    method: 'POST', headers: { ...(cookie && { cookie }), 'content-type': 'application/json' },
    body: JSON.stringify({ requests: [{ id: '1', method: 'GET', url: '/Requisitions' }] })
  }).then(async r => r.ok ? (await r.json()).responses[0].status : r.status)
  const asha = await signIn('asha.verma')
  assert.equal(await send(asha, 'employee'), 200)
  assert.equal(await send(asha, 'manager'), 403)
  assert.equal(await send(asha, 'admin'), 403)
  assert.equal(await send(undefined, 'employee'), 401)
})

test('saved data survives a sudden stop of the server', async () => {
  const kavya = await signIn('kavya.nair')
  const { body: { ID } } = await one(kavya, 'employee', 'POST', 'Requisitions', {
    IsActiveEntity: true, description: 'First-aid kits', items: [{ productName: 'First-aid kit', quantity: 4, unitPrice: '899.99' }]
  })
  await killServer()
  await startServer()

  assert.equal((await fetch(`${url}/auth/me`, { headers: { cookie: kavya } })).status, 401, 'sessions end with the server')
  const again = await one(await signIn('kavya.nair'), 'employee', 'GET', `Requisitions(ID=${ID},IsActiveEntity=true)?$expand=items`)
  assert.equal(again.body.totalAmount, '3599.96')
  assert.equal(again.body.items.length, 1)
  assertConsistent()
})
