const cds = require('@sap/cds')
const { STATUS, changeStatus } = require('./lib/workflow')

module.exports = class ManagerService extends cds.ApplicationService {
  init() {
    const { Requisitions } = this.entities

    const decide = async (req, action, decision) => {
      const { ID } = req.params.at(-1)
      const { userID, department } = req.user.attr
      const comments = req.data.comments?.trim() || null

      const requisition = await SELECT.one.from('procureflow.Requisitions')
        .columns('ID', 'employee_ID')
        .where({ ID, status: { '!=': STATUS.DRAFT }, 'employee.department_code': department })
      // The same answer for "missing" and "other department" gives nothing away.
      if (!requisition) return req.reject(404, 'Request not found.')
      if (requisition.employee_ID === userID) return req.reject(403, 'You cannot decide your own request.')
      if (action === 'REJECT' && !comments) return req.reject(400, 'Enter a reason for the rejection.', 'comments')

      await changeStatus(req, ID, action)
      await INSERT.into('procureflow.Approvals').entries({
        ID: cds.utils.uuid(),
        requisition_ID: ID,
        manager_ID: userID,
        level: 1,
        decision,
        comments,
        decidedAt: new Date().toISOString()
      })
      return SELECT.one.from(Requisitions).where({ ID })
    }

    this.on('approveRequest', Requisitions, req => decide(req, 'APPROVE', STATUS.APPROVED))
    this.on('rejectRequest', Requisitions, req => decide(req, 'REJECT', STATUS.REJECTED))

    return super.init()
  }
}
