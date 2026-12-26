sap.ui.define(['procureflow/shared/DashboardController', './analytics'], (DashboardController, analytics) => {
  'use strict'

  return DashboardController.extend('procureflow.admin.ext.Reports', {
    routeName: 'Reports',

    onInit(...args) {
      DashboardController.prototype.onInit.apply(this, args)
      for (const id of ['monthChart', 'departmentChart']) {
        analytics.setUpChart(this.byId(id), { colors: [analytics.REQUESTED, analytics.APPROVED], legend: true })
      }
    },

    read: () => analytics.read()
  })
})
