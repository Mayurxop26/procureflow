sap.ui.define([
  'procureflow/shared/DashboardController', 'procureflow/shared/api'
], (DashboardController, api) => {
  'use strict'

  const SERVICE = '/odata/v4/manager'

  return DashboardController.extend('procureflow.manager.ext.Dashboard', {
    async read() {
      const [totals, waiting, decisions] = await Promise.all([
        api.getList(`${SERVICE}/Requisitions`, {
          apply: 'groupby((status),aggregate($count as requests,totalAmount with sum as amount))'
        }),
        api.getList(`${SERVICE}/Requisitions`, {
          filter: "status eq 'PENDING_APPROVAL'", orderby: 'modifiedAt', top: 5,
          select: 'ID,requisitionNo,employeeName,description,totalAmount,modifiedAt'
        }),
        api.getList(`${SERVICE}/Approvals`, {
          select: 'ID,requisition_ID,requisitionNo,decision,managerName,totalAmount,decidedAt',
          orderby: 'decidedAt desc', top: 5
        })
      ])
      const of = status => totals.find(total => total.status === status) ?? { requests: 0, amount: 0 }
      return {
        pending: of('PENDING_APPROVAL'), approved: of('APPROVED'), rejected: of('REJECTED'),
        waiting: waiting.map(request => ({ ...request, target: `Requisitions(${request.ID})` })),
        decisions: decisions.map(decision => ({ ...decision, target: `Requisitions(${decision.requisition_ID})` }))
      }
    }
  })
})
