import React, { useEffect, useRef, useState, useMemo } from "react"
import {
  Search,
  Table as TableIcon,
  Eye,
  Database,
  Terminal,
  RefreshCw,
  Plus,
  ArrowRight,
  Server,
  Palette,
} from "lucide-react"
import {
  SchemaInfo,
  TableInfo,
  DatabaseInfo,
  ConnectionConfig,
} from "../../bindings/quartz/internal/domain/models"
import { Badge } from "./ui/Badge"

export interface CommandPaletteTabItem {
  id: string
  title: string
  type: "sql" | "structure" | "data"
  tableName?: string
  schemaName?: string
}

interface CommandPaletteProps {
  isOpen: boolean
  onClose: () => void
  schemas?: SchemaInfo[]
  tablesBySchema?: Record<string, TableInfo[]>
  tabs?: CommandPaletteTabItem[]
  databases?: DatabaseInfo[]
  savedConnections?: ConnectionConfig[]
  onSelectTable: (schema: string, table: string) => void
  onSelectTab: (tabId: string) => void
  onNewQueryTab: () => void
  onOpenConnectionModal: () => void
  onRefreshSchemas: () => void
  onSwitchDatabase?: (dbName: string) => void
  onQuickConnect?: (conn: ConnectionConfig) => void
  onOpenDesignSystem?: () => void
}

interface PaletteItem {
  id: string
  category: "Tables" | "Tabs" | "Databases" | "Connections" | "Actions"
  title: string
  subtitle?: string
  badge?: string
  icon: React.ReactNode
  action: () => void
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  schemas = [],
  tablesBySchema = {},
  tabs = [],
  databases = [],
  savedConnections = [],
  onSelectTable,
  onSelectTab,
  onNewQueryTab,
  onOpenConnectionModal,
  onRefreshSchemas,
  onSwitchDatabase,
  onQuickConnect,
  onOpenDesignSystem,
}) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)

  useEffect(() => {
    if (isOpen) {
      setSearchTerm("")
      setSelectedIndex(0)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [isOpen])

  // Aggregate all items
  const items: PaletteItem[] = useMemo(() => {
    const list: PaletteItem[] = []
    const query = searchTerm.trim().toLowerCase()

    // 1. Actions
    const actions: PaletteItem[] = [
      {
        id: "action-new-console",
        category: "Actions",
        title: "New Query Console",
        subtitle: "Open an empty SQL editor tab",
        badge: "Action",
        icon: <Plus className="w-3.5 h-3.5 text-accent" />,
        action: () => {
          onNewQueryTab()
          onClose()
        },
      },
      {
        id: "action-refresh-schemas",
        category: "Actions",
        title: "Refresh Schemas & Tables",
        subtitle: "Re-introspect catalog metadata",
        badge: "Action",
        icon: <RefreshCw className="w-3.5 h-3.5 text-status-success" />,
        action: () => {
          onRefreshSchemas()
          onClose()
        },
      },
      {
        id: "action-manage-connections",
        category: "Actions",
        title: "Manage Database Connections",
        subtitle: "Configure hosts, ports, credentials, and SSL",
        badge: "Connection",
        icon: <Database className="w-3.5 h-3.5 text-status-warning" />,
        action: () => {
          onOpenConnectionModal()
          onClose()
        },
      },
    ]

    if (onOpenDesignSystem) {
      actions.push({
        id: "action-design-system",
        category: "Actions",
        title: "Design System: Open Showcase & Tokens",
        subtitle: "View design tokens, component matrix, and typography scale",
        badge: "System",
        icon: <Palette className="w-3.5 h-3.5 text-accent" />,
        action: () => {
          onOpenDesignSystem()
          onClose()
        },
      })
    }

    actions.forEach((a) => {
      if (
        !query ||
        a.title.toLowerCase().includes(query) ||
        (a.subtitle && a.subtitle.toLowerCase().includes(query))
      ) {
        list.push(a)
      }
    })

    // 2. Open Tabs
    tabs.forEach((tab) => {
      if (!query || tab.title.toLowerCase().includes(query)) {
        list.push({
          id: `tab-${tab.id}`,
          category: "Tabs",
          title: tab.title,
          subtitle:
            tab.type === "sql"
              ? "Query Console"
              : `Table Inspector [${tab.schemaName}.${tab.tableName}]`,
          badge: tab.type === "sql" ? "SQL" : "Schema",
          icon:
            tab.type === "sql" ? (
              <Terminal className="w-3.5 h-3.5 text-accent" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-status-info" />
            ),
          action: () => {
            onSelectTab(tab.id)
            onClose()
          },
        })
      }
    })

    // 3. Saved Connections
    savedConnections.forEach((conn) => {
      const match =
        !query ||
        conn.name.toLowerCase().includes(query) ||
        conn.engine.toLowerCase().includes(query) ||
        conn.host.toLowerCase().includes(query)

      if (match) {
        list.push({
          id: `conn-${conn.id || conn.name}`,
          category: "Connections",
          title: conn.name,
          subtitle: `${conn.engine.toUpperCase()} • ${conn.host}:${conn.port}/${conn.database || ""}`,
          badge: conn.engine,
          icon: <Server className="w-3.5 h-3.5 text-accent" />,
          action: () => {
            if (onQuickConnect) {
              onQuickConnect(conn)
            } else {
              onOpenConnectionModal()
            }
            onClose()
          },
        })
      }
    })

    // 4. Databases
    databases.forEach((db) => {
      if (!query || db.name.toLowerCase().includes(query)) {
        list.push({
          id: `db-${db.name}`,
          category: "Databases",
          title: db.name,
          subtitle: `Database • Size: ${db.sizePretty || "Unknown"}`,
          badge: "DB",
          icon: <Database className="w-3.5 h-3.5 text-status-warning" />,
          action: () => {
            if (onSwitchDatabase) {
              onSwitchDatabase(db.name)
            }
            onClose()
          },
        })
      }
    })

    // 5. Introspected Tables
    schemas.forEach((schema) => {
      const tables = tablesBySchema[schema.name] || []
      tables.forEach((tbl) => {
        const fullPath = `${schema.name}.${tbl.name}`
        const match =
          !query ||
          tbl.name.toLowerCase().includes(query) ||
          fullPath.toLowerCase().includes(query)

        if (match) {
          list.push({
            id: `tbl-${schema.name}-${tbl.name}`,
            category: "Tables",
            title: tbl.name,
            subtitle: `${schema.name} • ~${tbl.estimatedRowCount ?? 0} rows`,
            badge: tbl.type === "VIEW" ? "View" : "Table",
            icon: <TableIcon className="w-3.5 h-3.5 text-secondary" />,
            action: () => {
              onSelectTable(schema.name, tbl.name)
              onClose()
            },
          })
        }
      })
    })

    return list
  }, [
    searchTerm,
    schemas,
    tablesBySchema,
    tabs,
    databases,
    savedConnections,
    onNewQueryTab,
    onRefreshSchemas,
    onOpenConnectionModal,
    onSwitchDatabase,
    onSelectTab,
    onSelectTable,
    onQuickConnect,
    onOpenDesignSystem,
    onClose,
  ])

  // Reset or bounds-check selection index
  useEffect(() => {
    if (selectedIndex >= items.length) {
      setSelectedIndex(Math.max(0, items.length - 1))
    }
  }, [items.length, selectedIndex])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1 < items.length ? prev + 1 : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : items.length - 1))
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (items[selectedIndex]) {
        items[selectedIndex].action()
      }
    } else if (e.key === "Escape") {
      onClose()
    }
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 bg-black/65 backdrop-blur-[2px] z-50 flex items-start justify-center pt-20 select-none wails-no-drag"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-surface border border-border-base rounded-md shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="p-3 border-b border-border-base flex items-center gap-3 bg-base">
          <Search className="w-4 h-4 text-accent shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setSelectedIndex(0)
            }}
            placeholder="Search tables, schemas, consoles, commands..."
            className="w-full bg-transparent text-sm text-primary placeholder:text-muted outline-none font-ui"
            onKeyDown={handleKeyDown}
          />
          <kbd className="px-1.5 py-0.5 bg-elevated border border-border-base rounded text-[10px] text-muted font-mono shrink-0">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5 text-xs">
          {items.length === 0 ? (
            <div className="p-6 text-center text-muted">
              <p>No results found for "{searchTerm}"</p>
            </div>
          ) : (
            items.map((item, idx) => {
              const isHighlighted = idx === selectedIndex
              return (
                <div
                  key={item.id}
                  className={`p-2 rounded flex items-center justify-between cursor-pointer transition-colors ${
                    isHighlighted
                      ? "bg-hover text-primary border border-border-hover"
                      : "hover:bg-hover text-secondary border border-transparent"
                  }`}
                  onClick={item.action}
                  onMouseEnter={() => setSelectedIndex(idx)}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="shrink-0">{item.icon}</div>
                    <div className="truncate">
                      <div className="font-mono text-primary truncate text-[12px]">
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div className="text-[10px] text-muted truncate">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-2">
                    {item.badge && (
                      <Badge size="micro" variant="neutral">
                        {item.badge}
                      </Badge>
                    )}
                    {isHighlighted && (
                      <ArrowRight className="w-3 h-3 text-accent" />
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer info */}
        <div className="px-3 py-1.5 border-t border-border-base bg-base text-[10px] text-muted flex items-center justify-between font-mono">
          <span>↑↓ to navigate • ↵ to select</span>
          <span>{items.length} items</span>
        </div>
      </div>
    </div>
  )
}
