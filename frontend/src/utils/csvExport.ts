/**
 * Utility for exporting tabular datasets to a downloadable CSV file.
 * Handles RFC-4180 double-quote escaping and triggers client-side download via Blob URL.
 */
export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
): void {
  const escapeCell = (
    val: string | number | boolean | null | undefined,
  ): string => {
    if (val === null || val === undefined) return '""'
    return `"${String(val).replace(/"/g, '""')}"`
  }

  const headerLine = headers
    .map((h) => `"${String(h).replace(/"/g, '""')}"`)
    .join(",")
  const rowLines = rows.map((row) => row.map(escapeCell).join(","))
  const content = [headerLine, ...rowLines].join("\n")

  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.setAttribute("href", url)
  link.setAttribute(
    "download",
    filename.endsWith(".csv") ? filename : `${filename}.csv`,
  )
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 100)
}
