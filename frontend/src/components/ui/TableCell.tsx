import React from "react"

export interface TableHeaderCellProps
  extends React.ThHTMLAttributes<HTMLTableCellElement> {
  isSorted?: "asc" | "desc" | false
  onSort?: () => void
}

export const TableHeaderCell: React.FC<TableHeaderCellProps> = ({
  children,
  isSorted = false,
  onSort,
  className = "",
  ...props
}) => {
  return (
    <th
      className={`h-7 px-2.5 text-left text-[11px] font-mono font-medium text-muted bg-elevated border-b border-r border-border-base select-none whitespace-nowrap overflow-hidden text-ellipsis ${
        onSort ? "cursor-pointer hover:text-primary hover:bg-hover" : ""
      } ${className}`}
      onClick={onSort}
      {...props}
    >
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <span className="truncate">{children}</span>
        {isSorted && (
          <span className="text-accent text-[10px] shrink-0">
            {isSorted === "asc" ? "▲" : "▼"}
          </span>
        )}
      </div>
    </th>
  )
}

export interface TableDataCellProps
  extends React.TdHTMLAttributes<HTMLTableCellElement> {
  isNull?: boolean
  isModified?: boolean
}

export const TableDataCell: React.FC<TableDataCellProps> = ({
  children,
  isNull = false,
  isModified = false,
  className = "",
  ...props
}) => {
  return (
    <td
      className={`h-7 px-2.5 text-xs font-mono border-b border-r border-border-subtle whitespace-nowrap overflow-hidden text-ellipsis select-text ${
        isNull ? "text-faint italic" : "text-primary"
      } ${isModified ? "bg-status-warning-bg/40 text-status-warning" : ""} ${className}`}
      {...props}
    >
      {isNull ? "NULL" : children}
    </td>
  )
}

export interface TableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  isSelected?: boolean
  isEven?: boolean
}

export const TableRow: React.FC<TableRowProps> = ({
  children,
  isSelected = false,
  isEven = false,
  className = "",
  ...props
}) => {
  return (
    <tr
      className={`transition-colors select-none ${
        isSelected
          ? "bg-accent-subtle/80 hover:bg-accent-subtle"
          : isEven
          ? "bg-base/40 hover:bg-hover/80"
          : "bg-transparent hover:bg-hover/80"
      } ${className}`}
      {...props}
    >
      {children}
    </tr>
  )
}
