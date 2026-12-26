const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { start, stop, call, tryLogin, signIn, mail, DEMO_PASSWORD } = require('./helpers/server')

before(start)
after(stop)

test('login returns the profile and a protected cookie, never the password hash', async () => {
  const { status, body, headers } = await tryLogin(' Asha.Verma@ProcureFlow.example ', DEMO_PASSWORD)
  assert.equal(status, 200)
  assert.equal(body.role, 'EMPLOYEE')
  assert.ok(!JSON.stringify(body).includes('scrypt'))
  assert.match(headers.get('set-cookie'), /HttpOnly/)
  assert.match(headers.get('set-cookie'), /SameSite=Strict/)
})

test('wrong password, unknown email and inactive user get the same answer', async () => {
  const answers = [
    await tryLogin(mail('kavya.nair'), 'wrong-password'),
    await tryLogin(mail('nobody'), DEMO_PASSWORD),
    await tryLogin(mail('old.account'), DEMO_PASSWORD)
  ]
  for (const { status, body } of answers) {
    assert.equal(status, 401)
    assert.deepEqual(body, answers[0].body)
  }
})

test('malformed logins are rejected', async () => {
  assert.equal((await call('POST', '/auth/login', { body: {} })).status, 400)
  assert.equal((await call('POST', '/auth/login', { body: { email: { a: 1 }, password: 'x' } })).status, 400)
  assert.equal((await tryLogin(mail('asha.verma'), 'x'.repeat(5000))).status, 400)
})

test('five wrong passwords lock the login, even for the right password', async () => {
  const email = mail('farhan.ali')
  for (let i = 0; i < 5; i++) assert.equal((await tryLogin(email, 'wrong-password')).status, 401)
  assert.equal((await tryLogin(email, DEMO_PASSWORD)).status, 429)
  assert.equal((await tryLogin(mail('meera.iyer'), DEMO_PASSWORD)).status, 200, 'others are unaffected')
})

test('logout ends the session on the server', async () => {
  const user = await signIn('asha.verma')
  assert.equal((await user.get('/auth/me')).body.fullName, 'Asha Verma')
  assert.equal((await user.post('/auth/logout')).status, 204)
  assert.equal((await user.get('/auth/me')).status, 401)
  assert.equal((await user.get('/odata/v4/employee/Requisitions')).status, 401)
})

test('each role reaches only its own service', async () => {
  const services = { employee: 'asha.verma', manager: 'priya.sharma', admin: 'arjun.rao' }
  for (const [role, name] of Object.entries(services)) {
    const user = await signIn(name)
    for (const service of Object.keys(services)) {
      const { status } = await user.get(`/odata/v4/${service}/Requisitions`)
      assert.equal(status, service === role ? 200 : 403, `${role} calling ${service}`)
    }
  }
})

test('nothing is available without a valid session', async () => {
  for (const service of ['employee', 'manager', 'admin']) {
    const path = `/odata/v4/${service}/Requisitions`
    assert.equal((await call('GET', path)).status, 401)
    assert.equal((await call('GET', path, { cookie: 'procureflow_session=forged' })).status, 401)
    const basic = 'Basic ' + Buffer.from('alice:').toString('base64')
    assert.equal((await call('GET', path, { headers: { authorization: basic } })).status, 401)
  }
})
