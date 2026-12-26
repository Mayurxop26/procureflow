// Small helpers for reading data outside the OData model, for example for dashboards.
sap.ui.define([], () => {
  'use strict'

  const toLogin = () => window.location.replace('/?expired')

  async function getJSON(url) {
    const response = await fetch(url, { headers: { Accept: 'application/json' } })
    if (response.status === 401) {
      toLogin()
      return new Promise(() => {}) // the page is being replaced
    }
    const body = await response.json()
    if (!response.ok) throw new Error(body.error?.message ?? 'The data could not be loaded.')
    return body
  }

  /** Reads a list. `options` are OData query options without the $ sign. */
  async function getList(path, options = {}) {
    const query = Object.entries(options).map(([key, value]) => `$${key}=${encodeURIComponent(value)}`).join('&')
    return (await getJSON(query ? `${path}?${query}` : path)).value
  }

  return { getJSON, getList, toLogin }
})
