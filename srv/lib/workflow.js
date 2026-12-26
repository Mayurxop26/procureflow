// The only place that changes a requisition's status, so no change can miss its audit entry.
const cds = require('@sap/cds')

const STATUS = {
  DRAFT: 'DRAFT', PENDING_APPROVAL: 'PENDING_APPROVAL', APPROVED: 'APPROVED', REJECTED: 'REJECTED'
}

// To add approval levels later, extend this table.
const TRANSITIONS = {
  SUBMIT: { from: STATUS.DRAFT, to: STATUS.PENDING_APPROVAL },
  APPROVE: { from: STATUS.PENDING_APPROVAL, to: STATUS.APPROVED },
  REJECT: { from: STATUS.PENDING_APPROVAL, to: STATUS.REJECTED }
}

function addHistory({ requisitionID, userID, previousStatus = null, newStatus, action }) {
  return INSERT.into('procureflow.ApprovalHistory').entries({
    ID: cds.utils.uuid(),
    requisition_ID: requisitionID,
    user_ID: userID,
    previousStatus,
    newStatus,
    action,
    timestamp: new Date().toISOString()
  })
}

const recordCreation = (requisitionID, userID) =>
  addHistory({ requisitionID, userID, newStatus: STATUS.DRAFT, action: 'CREATE' })

/**
 * Changes the status and records it. Both run in the request's transaction, so they succeed or fail together.
 * The status is part of the WHERE clause: if two people act at once, only the first one succeeds.
 */
async function changeStatus(req, requisitionID, action) {
  const { from, to } = TRANSITIONS[action]
  const changed = await UPDATE('procureflow.Requisitions')
    .set({ status: to })
    .where({ ID: requisitionID, status: from })
  if (changed !== 1) {
    return req.reject(409, `This request is no longer ${from.toLowerCase().replace('_', ' ')}. Refresh and try again.`)
  }
  await addHistory({ requisitionID, userID: req.user.attr.userID, previousStatus: from, newStatus: to, action })
}

module.exports = { STATUS, recordCreation, changeStatus }
