// Sends the login form and opens the workspace.
const form = document.getElementById('login')
const message = document.getElementById('message')
const button = form.querySelector('button')
const WORKSPACE = 'home.html'

const show = text => { message.textContent = text; message.hidden = !text }

fetch('/auth/me').then(response => { if (response.ok) location.replace(WORKSPACE) }).catch(() => {})
if (new URLSearchParams(location.search).has('expired')) show('Your session has ended. Sign in again.')

form.addEventListener('submit', async event => {
  event.preventDefault()
  show('')
  button.disabled = true
  try {
    const response = await fetch('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: form.email.value, password: form.password.value })
    })
    if (response.ok) return location.replace(WORKSPACE)
    show((await response.json()).error.message)
    form.password.select()
  } catch {
    show('The server cannot be reached. Check that it is running, then try again.')
  } finally {
    button.disabled = false
  }
})
