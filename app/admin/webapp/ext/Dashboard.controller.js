sap.ui.define([
  'procureflow/shared/DashboardController', 'procureflow/shared/api', './analytics'
], (DashboardController, api, analytics) => {
  'use strict'

  return DashboardController.extend('procureflow.admin.ext.Dashboard', {
    onInit(...args) {
      DashboardController.prototype.onInit.apply(this, args)
      analytics.setUpChart(this.byId('statusChart'), { colors: [analytics.REQUESTED], labels: true })
      analytics.setUpChart(this.byId('departmentChart'), {
        colors: [analytics.REQUESTED, analytics.APPROVED], legend: true
      })
    },

    async read() {
      const [summary, waiting, activity] = await Promise.all([
        analytics.read(),
        api.getList(`${analytics.SERVICE}/Requisitions`, {
          filter: "status eq 'PENDING_APPROVAL'", orderby: 'modifiedAt', top: 5,
          select: 'ID,requisitionNo,employeeName,departmentName,totalAmount,modifiedAt'
        }),
        api.getList(`${analytics.SERVICE}/ApprovalHistory`, {
          select: 'ID,requisition_ID,requisitionNo,userName,newStatus,timestamp', orderby: 'timestamp desc', top: 5
        })
      ])
      const of = status => summary.statuses.find(row => row.status === status) ?? { requests: 0, amount: 0 }
      return {
        ...summary,
        total: summary.statuses.reduce((sum, row) => sum + row.requests, 0),
        pending: of('PENDING_APPROVAL'), approved: of('APPROVED'), rejected: of('REJECTED'),
        waiting: waiting.map(row => ({ ...row, target: `Requisitions(${row.ID})` })),
        activity: activity.map(row => ({ ...row, target: `Requisitions(${row.requisition_ID})` }))
      }
    }
  })
})
