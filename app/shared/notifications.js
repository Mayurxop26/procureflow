// The bell in the header. Employees see decisions, managers see waiting requests.
sap.ui.define([
  'sap/m/ResponsivePopover', 'sap/m/List', 'sap/m/StandardListItem', 'sap/ui/core/routing/HashChanger',
  'sap/ui/base/ManagedObject', 'procureflow/shared/api', 'procureflow/shared/format'
], (ResponsivePopover, List, StandardListItem, HashChanger, ManagedObject, api, format) => {
  'use strict'

  // SAPUI5 reads {...} in constructor settings as a data binding, so text typed by people must be escaped.
  const plain = ManagedObject.escapeSettingsValue

  const REFRESH_MS = 60000

  const sources = {
    async EMPLOYEE() {
      const rows = await api.getList('/odata/v4/employee/Approvals', {
        select: 'ID,requisition_ID,decision,comments,decidedAt',
        expand: 'requisition($select=requisitionNo)', orderby: 'decidedAt desc', top: 10
      })
      return rows.map(row => ({
        title: `${row.requisition.requisitionNo} was ${row.decision === 'APPROVED' ? 'approved' : 'rejected'}`,
        description: row.comments ?? '',
        icon: row.decision === 'APPROVED' ? 'sap-icon://accept' : 'sap-icon://decline',
        state: format.statusState(row.decision),
        time: row.decidedAt,
        target: `Requisitions(ID=${row.requisition_ID},IsActiveEntity=true)`
      }))
    },
    async MANAGER() {
      const rows = await api.getList('/odata/v4/manager/Requisitions', {
        select: 'ID,requisitionNo,employeeName,totalAmount,modifiedAt',
        filter: "status eq 'PENDING_APPROVAL'", orderby: 'modifiedAt desc', top: 10
      })
      return rows.map(row => ({
        title: `${row.requisitionNo} needs your decision`,
        description: `${row.employeeName}, ${format.amount(row.totalAmount)}`,
        icon: 'sap-icon://pending', state: 'Warning', time: row.modifiedAt, target: `Requisitions(${row.ID})`
      }))
    }
  }

  /** Connects the bell of the shell bar for this user. The time of the last look is kept in the browser. */
  return function connect(shellBar, user) {
    const read = sources[user.role]
    if (!read) return
    const storageKey = `procureflow.notifications.${user.ID}`
    let entries = []

    const showCount = () => {
      const seen = localStorage.getItem(storageKey) ?? ''
      const count = entries.filter(entry => entry.time > seen).length
      shellBar.setNotificationsNumber(count ? String(count) : '')
    }
    const refresh = async () => {
      if (document.hidden) return
      try { entries = await read(); showCount() } catch { /* the next refresh tries again */ }
    }

    const list = new List({ noDataText: 'Nothing new', showSeparators: 'Inner' })
    const popover = new ResponsivePopover({
      title: 'Notifications', placement: 'Bottom', contentWidth: '24rem', content: [list]
    })
    shellBar.addDependent(popover)
    shellBar.setShowNotifications(true)
    shellBar.attachNotificationsPressed(event => {
      list.destroyItems()
      for (const entry of entries) {
        list.addItem(new StandardListItem({
          title: plain(entry.title), description: plain(entry.description), icon: entry.icon, wrapping: true,
          info: format.date(entry.time), infoState: entry.state, type: 'Active',
          press() { popover.close(); HashChanger.getInstance().setHash(entry.target) }
        }))
      }
      if (entries.length) localStorage.setItem(storageKey, entries.map(entry => entry.time).sort().at(-1))
      showCount()
      popover.openBy(event.getParameter('button'))
    })

    refresh()
    setInterval(refresh, REFRESH_MS)
    HashChanger.getInstance().attachEvent('hashChanged', refresh) // for example after a decision
    document.addEventListener('visibilitychange', refresh)
  }
})
