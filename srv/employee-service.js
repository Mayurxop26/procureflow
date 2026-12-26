const cds = require('@sap/cds')
const { STATUS, recordCreation, changeStatus } = require('./lib/workflow')

const DB_REQUISITIONS = 'procureflow.Requisitions'
const DB_ITEMS = 'procureflow.RequisitionItems'
const MAX_ITEMS = 100 // also keeps every possible total within the size of the amount field
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Next number of the current year, for example PR-2026-0012. A unique constraint guards against duplicates. */
async function nextRequisitionNo() {
  const prefix = `PR-${new Date().getFullYear()}-`
  const last = await SELECT.one.from(DB_REQUISITIONS)
    .columns('requisitionNo')
    .where({ requisitionNo: { like: `${prefix}%` } })
    .orderBy('length(requisitionNo) desc', 'requisitionNo desc')
  const number = last ? Number(last.requisitionNo.slice(prefix.length)) + 1 : 1
  return prefix + String(number).padStart(4, '0')
}

/** Adds up item totals in whole paise, which avoids rounding errors. */
function sumOf(items) {
  const paise = items.reduce((sum, item) => sum + Math.round(Number(item.totalPrice ?? 0) * 100), 0)
  return (paise / 100).toFixed(2)
}

/** Stores the total of the saved items on their requisition. */
async function updateTotal(requisitionID) {
  const items = await SELECT.from(DB_ITEMS).columns('totalPrice').where({ requisition_ID: requisitionID })
  const totalAmount = sumOf(items)
  await UPDATE(DB_REQUISITIONS).set({ totalAmount }).where({ ID: requisitionID })
  return totalAmount
}

module.exports = class EmployeeService extends cds.ApplicationService {
  init() {
    const { Requisitions, RequisitionItems } = this.entities

    const onlyWhileDraft = async req => {
      const { ID } = req.params.at(-1)
      const requisition = await SELECT.one.from(DB_REQUISITIONS).columns('status').where({ ID })
      if (requisition && requisition.status !== STATUS.DRAFT) {
        return req.reject(409, 'A submitted request can no longer be changed.')
      }
    }

    this.before(['CREATE', 'UPDATE'], Requisitions, req => {
      if (req.data.items?.length > MAX_ITEMS) {
        return req.reject(400, `A request can have at most ${MAX_ITEMS} items.`, 'items')
      }
      // CAP checks the range of an Integer, but would accept 1.5.
      for (const { quantity } of req.data.items ?? []) {
        if (quantity != null && !Number.isInteger(quantity)) {
          return req.reject(400, 'The quantity must be a whole number.', 'items')
        }
      }
    })

    this.before('CREATE', Requisitions, async req => {
      const { ID } = req.data
      if (!UUID.test(ID)) return req.reject(400, 'The ID is not valid.', 'ID')
      if (await SELECT.one.from(DB_REQUISITIONS).columns('ID').where({ ID })) {
        return req.reject(409, 'This request already exists.')
      }
      // Set here, never taken from the browser.
      req.data.employee_ID = req.user.attr.userID
      req.data.status = STATUS.DRAFT
      req.data.requisitionNo = await nextRequisitionNo()
    })
    this.before(['UPDATE', 'EDIT'], Requisitions, onlyWhileDraft)

    this.after(['CREATE', 'UPDATE'], Requisitions, async (result, req) => {
      const ID = req.data.ID ?? req.params.at(-1).ID
      const totalAmount = await updateTotal(ID)
      if (result && typeof result === 'object') result.totalAmount = totalAmount
      if (req.event === 'CREATE') await recordCreation(ID, req.user.attr.userID)
    })

    this.before('DELETE', Requisitions, req =>
      req.reject(405, 'Requests cannot be deleted, because the audit history must stay complete.'))

    // Saved items change only through their requisition, so the checks above always run.
    this.before(['CREATE', 'UPDATE', 'DELETE'], RequisitionItems, req =>
      req.reject(405, 'Change items by editing the request.'))

    // While the employee types, keep the totals of the open edit draft up to date.
    const DraftItems = RequisitionItems.drafts
    const updateDraftTotal = async requisition_ID => {
      const items = await SELECT.from(DraftItems).columns('totalPrice').where({ requisition_ID })
      await UPDATE(Requisitions.drafts).set({ totalAmount: sumOf(items) }).where({ ID: requisition_ID })
    }

    this.after(['NEW', 'PATCH'], DraftItems, async (_, req) => {
      const ID = req.data.ID ?? req.params.at(-1).ID
      // CAP never writes calculated fields, but draft tables do not calculate them. Hence plain SQL.
      await cds.run('UPDATE EmployeeService_RequisitionItems_drafts SET totalPrice = round(quantity * unitPrice, 2) WHERE ID = ?', [ID])
      const item = await SELECT.one.from(DraftItems).columns('requisition_ID').where({ ID })
      await updateDraftTotal(item.requisition_ID)
    })

    this.on('CANCEL', DraftItems, async (req, next) => {
      const { ID } = req.params.at(-1)
      const item = await SELECT.one.from(DraftItems).columns('requisition_ID').where({ ID })
      const result = await next()
      if (item) await updateDraftTotal(item.requisition_ID)
      return result
    })

    this.on('submit', Requisitions, async req => {
      const { ID } = req.params.at(-1)
      const requisition = await SELECT.one.from(DB_REQUISITIONS)
        .where({ ID, employee_ID: req.user.attr.userID })
      if (!requisition) return req.reject(404, 'Request not found.')
      if (!requisition.description?.trim()) return req.reject(400, 'Enter the purpose before submitting.', 'description')
      const item = await SELECT.one.from(DB_ITEMS).columns('ID').where({ requisition_ID: ID })
      if (!item) return req.reject(400, 'Add at least one item before submitting.', 'items')

      await changeStatus(req, ID, 'SUBMIT')
      return SELECT.one.from(Requisitions).where({ ID })
    })

    return super.init()
  }
}
