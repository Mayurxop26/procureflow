// Base for all dashboard pages: loads the data each time the page opens and handles navigation.
sap.ui.define([
  'sap/fe/core/PageController', 'sap/ui/model/json/JSONModel', 'sap/ui/core/routing/HashChanger'
], (PageController, JSONModel, HashChanger) => {
  'use strict'

  return PageController.extend('procureflow.shared.DashboardController', {
    /** Name of the route in manifest.json that shows this page. */
    routeName: 'Dashboard',

    onInit(...args) {
      PageController.prototype.onInit.apply(this, args)
      this.dashboard = new JSONModel({ busy: true })
      this.dashboard.setSizeLimit(1000)
      this.getView().setModel(this.dashboard, 'dash')
      this.getAppComponent().getRouter().getRoute(this.routeName).attachPatternMatched(this.load, this)
      this.load()
    },

    /** Subclasses return the page's data. */
    async read() { return {} },

    async load() {
      try {
        this.dashboard.setData({ ...(await this.read()), busy: false })
      } catch (error) {
        this.dashboard.setData({ busy: false, error: error.message })
      }
    },

    /** Opens the address in the pressed control's custom data "target". */
    onOpen(event) {
      HashChanger.getInstance().setHash(event.getSource().data('target'))
    }
  })
})
