// Loads the browser modules from app/ in Node, so tests run the real frontend code against the real API.
// SAPUI5 itself is replaced by small stand-ins; nothing here draws a screen.
const { readFileSync } = require('node:fs')
const { join, posix } = require('node:path')

const APP = join(__dirname, '../../app')
const FOLDERS = {
  'procureflow/shared': 'shared', 'procureflow/employee': 'employee/webapp',
  'procureflow/manager': 'manager/webapp', 'procureflow/admin': 'admin/webapp'
}

/** Imitates SAPUI5's Class.extend(name, members). */
function extendable(parent = Object.prototype) {
  function Class() {}
  Class.prototype = Object.create(parent)
  Class.extend = (name, members) => extendable(Object.assign(Object.create(Class.prototype), members))
  return Class
}

/** Returns load(name), which gives the module as this signed-in user would get it. */
module.exports = function browserFor(user, baseUrl) {
  const requests = []
  const stored = new Map()
  const window = { location: { replace: url => { window.redirectedTo = url } } }
  const globals = {
    window,
    document: { hidden: false, addEventListener() {} },
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    setInterval() {},
    async fetch(url, options) {
      const response = await fetch(baseUrl + url, { ...options, headers: { ...options?.headers, cookie: user.cookie } })
      requests.push({ url, status: response.status })
      return response
    }
  }
  class Control {
    constructor(settings) {
      this.settings = {}
      this.items = []
      for (const [name, value] of Object.entries(settings ?? {})) {
        // Like SAPUI5: an unescaped bracket in a text starts a data binding.
        if (typeof value === 'string' && /(^|[^\\])[{}]/.test(value)) throw new Error(`Data binding in ${name}: ${value}`)
        this.settings[name] = typeof value === 'string' ? value.replace(/\\([\\{}])/g, '$1') : value
      }
    }
    addItem(item) { this.items.push(item) }
    destroyItems() { this.items = [] }
    openBy() {}
  }
  const sapui5 = name => {
    if (name.endsWith('/PageController')) return extendable()
    if (name.endsWith('/ManagedObject')) {
      return { escapeSettingsValue: value => typeof value === 'string' ? value.replace(/([\\{}])/g, '\\$1') : value }
    }
    if (name.endsWith('/HashChanger')) return { getInstance: () => ({ setHash() {}, attachEvent() {} }) }
    if (name.endsWith('/DateFormat')) {
      const instance = () => ({ format: date => date.toISOString() })
      return { getDateInstance: instance, getDateTimeInstance: instance }
    }
    return Control
  }

  const cache = new Map()
  function load(name) {
    if (name.startsWith('sap/')) return sapui5(name)
    if (cache.has(name)) return cache.get(name)
    const root = Object.keys(FOLDERS).find(prefix => name.startsWith(`${prefix}/`))
    const code = readFileSync(join(APP, FOLDERS[root], `${name.slice(root.length + 1)}.js`), 'utf8')
    let result
    const define = (names, factory) => {
      result = factory(...names.map(n => load(n.startsWith('.') ? posix.join(posix.dirname(name), n) : n)))
    }
    new Function('sap', ...Object.keys(globals), code)({ ui: { define } }, ...Object.values(globals))
    cache.set(name, result)
    return result
  }
  return { load, requests, window }
}
