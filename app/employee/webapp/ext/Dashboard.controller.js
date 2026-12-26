sap.ui.define([
  'procureflow/shared/DashboardController', 'procureflow/shared/api'
], (DashboardController, api) => {
  'use strict'

  const SERVICE = '/odata/v4/employee'

  return DashboardController.extend('procureflow.employee.ext.Dashboard', {
    async read() {
      const [requests, decisions] = await Promise.all([
        api.getList(`${SERVICE}/Requisitions`, {
          filter: 'IsActiveEntity eq true', orderby: 'createdAt desc',
          select: 'ID,requisitionNo,description,status,totalAmount,createdAt'
        }),
        api.getList(`${SERVICE}/Approvals`, {
          select: 'ID,requisition_ID,decision,comments,decidedAt,managerName',
          expand: 'requisition($select=requisitionNo)', orderby: 'decidedAt desc', top: 5
        })
      ])
      const byStatus = status => requests.filter(request => request.status === status)
      const target = ID => `Requisitions(ID=${ID},IsActiveEntity=true)`
      return {
        draft: byStatus('DRAFT').length,
        pending: byStatus('PENDING_APPROVAL').length,
        approved: byStatus('APPROVED').length,
        rejected: byStatus('REJECTED').length,
        approvedAmount: byStatus('APPROVED').reduce((sum, request) => sum + Number(request.totalAmount), 0),
        recent: requests.slice(0, 5).map(request => ({ ...request, target: target(request.ID) })),
        decisions: decisions.map(decision => ({ ...decision, target: target(decision.requisition_ID) }))
      }
    },

    async onCreate() {
      await this.editFlow.createDocument('/Requisitions', { creationMode: 'NewPage' })
    }
  })
})
