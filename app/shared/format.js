// Formatters used by the dashboards.
sap.ui.define(['sap/ui/core/format/DateFormat'], DateFormat => {
  'use strict'

  const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', trailingZeroDisplay: 'stripIfInteger' })
  const STATES = { DRAFT: 'None', PENDING_APPROVAL: 'Warning', APPROVED: 'Success', REJECTED: 'Error' }
  const NAMES = { DRAFT: 'Draft', PENDING_APPROVAL: 'Pending approval', APPROVED: 'Approved', REJECTED: 'Rejected' }

  return {
    amount: value => rupees.format(Number(value ?? 0)),
    /** Short form for chart axes, in lakh and crore. */
    shortAmount(value) {
      const [size, unit] = value >= 1e7 ? [1e7, ' Cr'] : value >= 1e5 ? [1e5, ' L'] : [1, '']
      return `₹${(value / size).toLocaleString('en-IN', { maximumFractionDigits: 1 })}${unit}`
    },
    date: value => value ? DateFormat.getDateInstance({ style: 'medium' }).format(new Date(value)) : '',
    dateTime: value => value ? DateFormat.getDateTimeInstance({ style: 'medium/short' }).format(new Date(value)) : '',
    statusState: status => STATES[status] ?? 'None',
    statusName: status => NAMES[status] ?? '',
    waiting(value) {
      if (!value) return ''
      const days = Math.floor((Date.now() - new Date(value)) / 86400000)
      return days < 1 ? 'Today' : days === 1 ? '1 day' : `${days} days`
    },
    month(value) {
      const [year, month] = value.split('-')
      return new Date(year, month - 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
    }
  }
})
