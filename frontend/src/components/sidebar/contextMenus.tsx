import {
  Terminal,
  RefreshCw,
  Folder,
  Check,
  Power,
  Settings,
  Trash2,
  Plus,
  Copy,
  Play,
  Eye,
  FileCode,
  Pencil,
  Clock,
} from "lucide-react"
import {
  DatabaseInfo,
  SchemaInfo,
  TableInfo,
  TableDetails,
  ConnectionConfig,
} from "../../../bindings/quartz/internal/domain/models"
import { ConnectedDataSource } from "../../types/database"
import { Workspace } from "../../types/workspace"
import { ContextMenuItem } from "../ContextMenu"
import { copyToClipboard } from "../../utils/clipboard"

export interface DataSourceMenuOptions {
  source: ConnectedDataSource
  workspaces?: Workspace[]
  onNewConsoleTab?: (sourceId?: string, dbName?: string, schemaName?: string, defaultSql?: string) => void
  handleTriggerRefresh: (sourceId?: string) => void
  onToggleConnectionInWorkspace?: (workspaceId: string, connectionId: string) => void
  onDisconnectSource?: (sourceId: string) => void
  onEditConnection?: (config: ConnectionConfig) => void
  onRequestDeleteConnection?: (connId: string, connName: string) => void
  onDeleteConnection?: (connId: string) => void
}

export function buildDataSourceContextMenu(options: DataSourceMenuOptions): ContextMenuItem[] {
  const {
    source,
    workspaces,
    onNewConsoleTab,
    handleTriggerRefresh,
    onToggleConnectionInWorkspace,
    onDisconnectSource,
    onEditConnection,
    onRequestDeleteConnection,
    onDeleteConnection,
  } = options

  return [
    {
      label: "New Query Console",
      icon: <Terminal className="w-3.5 h-3.5 text-accent" />,
      onClick: () => {
        if (onNewConsoleTab)
          onNewConsoleTab(source.id, source.config.database)
      },
    },
    {
      label:
        source.status === "error" || Boolean(source.error)
          ? "Retry Connection"
          : "Refresh Catalogs",
      icon: (
        <RefreshCw
          className={`w-3.5 h-3.5 ${
            source.status === "error" || Boolean(source.error)
              ? "text-status-danger"
              : ""
          }`}
        />
      ),
      shortcut: "⌘R",
      onClick: () => handleTriggerRefresh(source.id),
    },
    { divider: true },
    ...(workspaces && workspaces.length > 0
      ? [
          {
            label: "Assign to Workspace",
            icon: <Folder className="w-3.5 h-3.5 text-[#E6B450]" />,
            children: workspaces.map((ws) => ({
              label: ws.name,
              icon: ws.connectionIds?.includes(source.id) ? (
                <Check className="w-3 h-3 text-status-success" />
              ) : undefined,
              onClick: () => {
                if (onToggleConnectionInWorkspace) {
                  onToggleConnectionInWorkspace(ws.id, source.id)
                }
              },
            })),
          },
          { divider: true },
        ]
      : []),
    {
      label: "Disconnect DataSource",
      icon: <Power className="w-3.5 h-3.5 text-status-danger" />,
      onClick: () => {
        if (onDisconnectSource) onDisconnectSource(source.id)
      },
    },
    {
      label: "Edit Connection...",
      icon: <Settings className="w-3.5 h-3.5" />,
      onClick: () => {
        if (onEditConnection) onEditConnection(source.config)
      },
    },
    {
      label: "Delete Saved DataSource...",
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      onClick: () => {
        if (source.config.id) {
          if (onRequestDeleteConnection) {
            onRequestDeleteConnection(source.config.id, source.config.name)
          } else if (onDeleteConnection) {
            onDeleteConnection(source.config.id)
          }
        }
      },
    },
  ]
}

export interface DatabaseMenuOptions {
  sourceId: string
  db: DatabaseInfo
  source?: ConnectedDataSource
  onNewConsoleTab?: (sourceId?: string, dbName?: string, schemaName?: string, defaultSql?: string) => void
  onExpandDatabase: (sourceId: string, dbName: string) => void
  onExpandSchema: (sourceId: string, dbName: string, schema: string) => void
  onRequestDropDatabase?: (sourceId: string, dbName: string) => void
  onRequestAddKey?: (sourceId: string, dbName: string) => void
}

export function buildDatabaseContextMenu(options: DatabaseMenuOptions): ContextMenuItem[] {
  const {
    sourceId,
    db,
    source,
    onNewConsoleTab,
    onExpandDatabase,
    onExpandSchema,
    onRequestDropDatabase,
    onRequestAddKey,
  } = options

  const rawEngine = (source?.config?.engine || "").toLowerCase()
  const isRedis = rawEngine.includes("redis")
  const isMySQL = rawEngine.includes("mysql") || rawEngine.includes("mariadb")
  const isSQLite = rawEngine.includes("sqlite")

  return [
    {
      label: isRedis ? "New CLI Console" : "New Query Console",
      icon: <Terminal className="w-3.5 h-3.5 text-accent" />,
      shortcut: "⌘L",
      onClick: () => {
        if (onNewConsoleTab)
          onNewConsoleTab(sourceId, db.name, isMySQL ? db.name : undefined)
      },
    },
    ...(isRedis
      ? [
          {
            label: "New Key...",
            icon: <Plus className="w-3.5 h-3.5 text-status-success" />,
            onClick: () => {
              if (onRequestAddKey) onRequestAddKey(sourceId, db.name)
            },
          },
        ]
      : []),
    ...(isMySQL
      ? [
          {
            label: "New Table...",
            icon: <Plus className="w-3.5 h-3.5 text-status-success" />,
            onClick: () => {
              if (onNewConsoleTab) {
                onNewConsoleTab(
                  sourceId,
                  db.name,
                  db.name,
                  `CREATE TABLE \`${db.name}\`.\`new_table\` (\n  id INT AUTO_INCREMENT PRIMARY KEY,\n  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n);`,
                )
              }
            },
          },
        ]
      : []),
    {
      label: isRedis
        ? "Refresh Keys"
        : isMySQL
          ? "Refresh Database"
          : "Refresh Schemas",
      icon: <RefreshCw className="w-3.5 h-3.5" />,
      shortcut: "⌘R",
      onClick: () => {
        onExpandDatabase(sourceId, db.name)
        if (isMySQL) {
          onExpandSchema(sourceId, db.name, db.name)
        }
      },
    },
    {
      label: "Copy Database Name",
      icon: <Copy className="w-3.5 h-3.5" />,
      onClick: () => {
        void copyToClipboard(db.name)
      },
    },
    { divider: true },
    {
      label: isSQLite ? "Drop All Tables..." : "Drop Database...",
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      onClick: () => {
        if (onRequestDropDatabase) onRequestDropDatabase(sourceId, db.name)
      },
    },
  ]
}

export interface SchemaMenuOptions {
  sourceId: string
  dbName: string
  sc: SchemaInfo
  onNewConsoleTab?: (sourceId?: string, dbName?: string, schemaName?: string, defaultSql?: string) => void
  onExpandSchema: (sourceId: string, dbName: string, schema: string) => void
  onRequestDropSchema?: (sourceId: string, dbName: string, schema: string) => void
}

export function buildSchemaContextMenu(options: SchemaMenuOptions): ContextMenuItem[] {
  const {
    sourceId,
    dbName,
    sc,
    onNewConsoleTab,
    onExpandSchema,
    onRequestDropSchema,
  } = options

  return [
    {
      label: "New Query Console",
      icon: <Terminal className="w-3.5 h-3.5 text-accent" />,
      shortcut: "⌘L",
      onClick: () => {
        if (onNewConsoleTab) onNewConsoleTab(sourceId, dbName, sc.name)
      },
    },
    {
      label: "New Table...",
      icon: <Plus className="w-3.5 h-3.5 text-status-success" />,
      onClick: () => {
        if (onNewConsoleTab) {
          onNewConsoleTab(
            sourceId,
            dbName,
            sc.name,
            `CREATE TABLE "${sc.name}"."new_table" (\n  id SERIAL PRIMARY KEY,\n  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n);`,
          )
        }
      },
    },
    {
      label: "Refresh Schema",
      icon: <RefreshCw className="w-3.5 h-3.5" />,
      shortcut: "⌘R",
      onClick: () => onExpandSchema(sourceId, dbName, sc.name),
    },
    {
      label: "Copy Qualified Name",
      icon: <Copy className="w-3.5 h-3.5" />,
      onClick: () => {
        void copyToClipboard(`"${sc.name}"`)
      },
    },
    { divider: true },
    {
      label: "Drop Schema...",
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      onClick: () => {
        if (onRequestDropSchema)
          onRequestDropSchema(sourceId, dbName, sc.name)
      },
    },
  ]
}

export interface TableMenuOptions {
  sourceId: string
  dbName: string
  schemaName: string
  table: TableInfo
  source?: ConnectedDataSource
  tableDetailsCache: Record<string, TableDetails>
  onQueryTable: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
    engine?: string,
  ) => void
  onSelectTable: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
  ) => void
  onNewConsoleTab?: (
    sourceId?: string,
    dbName?: string,
    schemaName?: string,
    defaultSql?: string,
  ) => void
  onRequestTruncateTable?: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
  ) => void
  onRequestDropTable?: (
    sourceId: string,
    dbName: string,
    schema: string,
    tableName: string,
  ) => void
  onRequestEditKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestSetTtl?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestRenameKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestDeleteKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestAddKey?: (sourceId: string, dbName: string) => void
}

export interface RedisKeyMenuOptions {
  sourceId: string
  dbName: string
  schemaName?: string
  table: TableInfo
  source?: ConnectedDataSource
  tableDetailsCache?: Record<string, TableDetails>
  onQueryTable?: (
    sourceId: string,
    dbName: string,
    schema: string,
    table: string,
    engine?: string,
  ) => void
  onSelectTable?: (
    sourceId: string,
    dbName: string,
    schema: string,
    table: string,
  ) => void
  onNewConsoleTab?: (
    sourceId?: string,
    dbName?: string,
    schemaName?: string,
    defaultSql?: string,
  ) => void
  onRequestEditKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestSetTtl?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestRenameKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestDeleteKey?: (sourceId: string, dbName: string, keyName: string) => void
  onRequestAddKey?: (sourceId: string, dbName: string) => void
}

export function buildRedisKeyContextMenu(
  options: RedisKeyMenuOptions,
): ContextMenuItem[] {
  const {
    sourceId,
    dbName,
    schemaName = "0",
    table,
    source,
    tableDetailsCache = {},
    onQueryTable,
    onNewConsoleTab,
    onRequestEditKey,
    onRequestSetTtl,
    onRequestRenameKey,
    onRequestDeleteKey,
    onRequestAddKey,
  } = options

  return [
    {
      label: "Open Key",
      icon: <Eye className="w-3.5 h-3.5 text-accent" />,
      shortcut: "Enter",
      onClick: () => {
        if (onQueryTable) {
          onQueryTable(
            sourceId,
            dbName,
            schemaName,
            table.name,
            source?.config?.engine || "redis",
          )
        }
      },
    },
    {
      label: "Edit Value",
      icon: <Pencil className="w-3.5 h-3.5 text-[#4FA39C]" />,
      shortcut: "E",
      onClick: () => {
        if (onRequestEditKey) {
          onRequestEditKey(sourceId, dbName, table.name)
        } else if (onQueryTable) {
          onQueryTable(
            sourceId,
            dbName,
            schemaName,
            table.name,
            source?.config?.engine || "redis",
          )
        }
      },
    },
    {
      label: "New Key...",
      icon: <Plus className="w-3.5 h-3.5 text-status-success" />,
      onClick: () => {
        if (onRequestAddKey) onRequestAddKey(sourceId, dbName)
      },
    },
    {
      label: "Copy Key Name",
      icon: <Copy className="w-3.5 h-3.5" />,
      shortcut: "⌘C",
      onClick: () => {
        void copyToClipboard(table.name)
      },
    },
    {
      label: "Copy Value",
      icon: <FileCode className="w-3.5 h-3.5" />,
      onClick: () => {
        const cached =
          tableDetailsCache[`${sourceId}:${dbName}:${dbName}.${table.name}`] ||
          tableDetailsCache[
            `${sourceId}:${dbName}:${schemaName}.${table.name}`
          ] ||
          tableDetailsCache[`${dbName}.${table.name}`] ||
          tableDetailsCache[`${schemaName}.${table.name}`]
        const val = cached?.ddl || table.name
        void copyToClipboard(val)
      },
    },
    { divider: true },
    {
      label: "Set TTL",
      icon: <Clock className="w-3.5 h-3.5" />,
      onClick: () => {
        if (onRequestSetTtl) onRequestSetTtl(sourceId, dbName, table.name)
      },
    },
    {
      label: "Rename",
      icon: <Pencil className="w-3.5 h-3.5" />,
      onClick: () => {
        if (onRequestRenameKey) onRequestRenameKey(sourceId, dbName, table.name)
      },
    },
    {
      label: "New CLI Console",
      icon: <Terminal className="w-3.5 h-3.5 text-accent" />,
      shortcut: "⌘L",
      onClick: () => {
        if (onNewConsoleTab) onNewConsoleTab(sourceId, dbName, schemaName, "")
      },
    },
    { divider: true },
    {
      label: "Drop",
      icon: <Trash2 className="w-3.5 h-3.5" />,
      shortcut: "⌫",
      danger: true,
      onClick: () => {
        if (onRequestDeleteKey) onRequestDeleteKey(sourceId, dbName, table.name)
      },
    },
  ]
}

export function buildTableContextMenu(
  options: TableMenuOptions,
): ContextMenuItem[] {
  const {
    sourceId,
    dbName,
    schemaName,
    table,
    source,
    tableDetailsCache,
    onQueryTable,
    onSelectTable,
    onNewConsoleTab,
    onRequestTruncateTable,
    onRequestDropTable,
  } = options

  const isRedis = (source?.config?.engine || "")
    .toLowerCase()
    .includes("redis")
  if (isRedis) {
    return buildRedisKeyContextMenu(options)
  }

  const isMySQL = (source?.config?.engine || "")
    .toLowerCase()
    .includes("mysql")
  const qualifiedName = isMySQL
    ? `\`${schemaName}\`.\`${table.name}\``
    : `"${schemaName}"."${table.name}"`

  const resolveCachedTableDetails = () =>
    tableDetailsCache[`${sourceId}:${dbName}:${schemaName}.${table.name}`] ||
    tableDetailsCache[`${sourceId}:${dbName}:${dbName}.${table.name}`] ||
    tableDetailsCache[`${schemaName}.${table.name}`]

  return [
    {
      label: "Select First 1,000 Rows",
      icon: <Play className="w-3.5 h-3.5 text-accent fill-current" />,
      shortcut: "Enter",
      onClick: () =>
        onQueryTable(
          sourceId,
          dbName,
          schemaName,
          table.name,
          source?.config?.engine,
        ),
    },
    {
      label: "Inspect Structure & DDL",
      icon: <Eye className="w-3.5 h-3.5 text-status-success" />,
      onClick: () => onSelectTable(sourceId, dbName, schemaName, table.name),
    },
    {
      label: "New Query Console",
      icon: <Terminal className="w-3.5 h-3.5 text-accent" />,
      onClick: () => {
        if (onNewConsoleTab) {
          onNewConsoleTab(sourceId, dbName, schemaName, "")
        }
      },
    },
    {
      label: "Copy Qualified Name",
      icon: <Copy className="w-3.5 h-3.5" />,
      onClick: () => {
        void copyToClipboard(qualifiedName)
      },
    },
    { divider: true },
    {
      label: "SQL Scripts",
      icon: <FileCode className="w-3.5 h-3.5" />,
      children: [
        {
          label: "Generate SELECT Statement",
          onClick: () => {
            if (onNewConsoleTab) {
              onNewConsoleTab(
                sourceId,
                dbName,
                schemaName,
                `SELECT * FROM ${qualifiedName} WHERE true LIMIT 100;`,
              )
            }
          },
        },
        {
          label: "Generate INSERT Statement",
          onClick: () => {
            const cached = resolveCachedTableDetails()
            const cols =
              cached?.columns
                ?.map((c) => (isMySQL ? `\`${c.name}\`` : `"${c.name}"`))
                .join(", ") || "col1, col2"
            const vals =
              cached?.columns
                ?.map((_, i) => (isMySQL ? "?" : `$${i + 1}`))
                .join(", ") || "val1, val2"
            if (onNewConsoleTab) {
              onNewConsoleTab(
                sourceId,
                dbName,
                schemaName,
                `INSERT INTO ${qualifiedName} (${cols})\nVALUES (${vals});`,
              )
            }
          },
        },
        {
          label: "Copy Table DDL to Clipboard",
          onClick: () => {
            const cached = resolveCachedTableDetails()
            if (cached?.ddl) {
              void copyToClipboard(cached.ddl)
            } else {
              void copyToClipboard(
                `-- Introspecting DDL for ${qualifiedName}...\nSELECT * FROM ${qualifiedName};`,
              )
            }
          },
        },
      ],
    },
    { divider: true },
    {
      label: "Truncate Table...",
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      onClick: () => {
        if (onRequestTruncateTable)
          onRequestTruncateTable(sourceId, dbName, schemaName, table.name)
      },
    },
    {
      label: "Drop Table...",
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      onClick: () => {
        if (onRequestDropTable)
          onRequestDropTable(sourceId, dbName, schemaName, table.name)
      },
    },
  ]
}
