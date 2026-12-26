// Extends the standard CAP server with the login endpoints.
const cds = require('@sap/cds')
const addAuthRoutes = require('./auth/routes')

cds.on('bootstrap', app => {
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set({
      'X-Frame-Options': 'DENY', // other sites cannot show the app inside their pages
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin'
    })
    next()
  })
  addAuthRoutes(app)
})

// The browser app is served from this same address, so no other origin needs access.
module.exports = options => cds.server({ ...options, cors: false })
