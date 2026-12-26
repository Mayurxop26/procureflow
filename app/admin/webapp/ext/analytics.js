// Reads the analytics views and sets up the charts for the admin pages.
sap.ui.define([
  'procureflow/shared/api', 'procureflow/shared/format', 'sap/viz/ui5/format/ChartFormatter', 'sap/viz/ui5/api/env/Format'
], (api, format, ChartFormatter, Format) => {
  'use strict'

  // Charts would write 100,000; Indian readers expect 1,00,000 or 1 lakh.
  function useIndianAmounts() {
    const formatter = ChartFormatter.getInstance()
    formatter.registerCustomFormatter('rupees', format.amount)
    formatter.registerCustomFormatter('shortRupees', format.shortAmount)
    Format.numericFormatter(formatter)
  }

  const SERVICE = '/odata/v4/admin'
  // Checked for colour-blind readers and for contrast on white.
  const REQUESTED = '#0070F2'
  const APPROVED = '#C87B00'
  const STATUS_ORDER = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'DRAFT']

  const toNumbers = row => ({
    ...row,
    requests: Number(row.requests),
    ...('amount' in row && { amount: Number(row.amount) }),
    ...('requestedAmount' in row && {
      requestedAmount: Number(row.requestedAmount), approvedAmount: Number(row.approvedAmount)
    })
  })

  async function read() {
    const [statuses, departments, months] = await Promise.all([
      api.getList(`${SERVICE}/StatusSummary`),
      api.getList(`${SERVICE}/DepartmentSummary`, { orderby: 'requestedAmount desc' }),
      api.getList(`${SERVICE}/MonthlySummary`, { orderby: 'month' })
    ])
    return {
      statuses: statuses.map(toNumbers).sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)),
      departments: departments.map(toNumbers),
      months: months.map(row => ({ ...toNumbers(row), monthName: format.month(row.month) }))
    }
  }

  /** One look for all charts: no title inside the plot, quiet axes, fixed colours, tooltips on. */
  function setUpChart(chart, { colors, legend = false, labels = false }) {
    useIndianAmounts()
    chart.setVizProperties({
      title: { visible: false },
      legend: { visible: legend },
      legendGroup: { layout: { position: 'top', alignment: 'topLeft' } },
      categoryAxis: { title: { visible: false } },
      valueAxis: { title: { visible: false }, visible: !labels, label: { formatString: 'shortRupees' } },
      plotArea: {
        colorPalette: colors,
        dataLabel: { visible: labels, position: 'outside' },
        dataPointSize: { min: 8, max: 40 }, // thinner bars instead of a scrollbar when space is short
        gridline: { visible: !labels }
      },
      tooltip: { visible: true, ...(!labels && { formatString: 'rupees' }) },
      interaction: { selectability: { mode: 'EXCLUSIVE' } }
    })
  }

  return { SERVICE, REQUESTED, APPROVED, read, setUpChart }
})
