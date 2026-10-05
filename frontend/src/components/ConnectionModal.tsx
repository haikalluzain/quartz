import React from "react"
import {
  ConnectionConfig,
  SSLMode,
  TestConnectionResult,
  EngineType,
} from "../../bindings/quartz/internal/domain/models"
import {
  Server,
  Zap,
  CheckCircle2,
  XCircle,
  X,
  Shield,
  Trash2,
  Save,
  Database,
} from "lucide-react"
import {
  getDatabaseBrandIcon,
  PostgresIcon,
  MySQLIcon,
  RedisIcon,
  SQLiteIcon,
} from "./icons/DatabaseIcons"
import { Button } from "./ui/Button"
import { Input } from "./ui/Input"

interface ConnectionModalProps {
  isOpen: boolean
  onClose: () => void
  config: ConnectionConfig
  setConfig: React.Dispatch<React.SetStateAction<ConnectionConfig>>
  savedConnections?: ConnectionConfig[]
  onSelectSavedConnection?: (conn: ConnectionConfig) => void
  onNewConnection?: () => void
  onTest: () => Promise<void>
  onConnect: () => Promise<void>
  onSaveOnly?: () => Promise<void>
  onDeleteConnection?: (id: string) => Promise<void> | void
  onRequestDeleteConnection?: (id: string, name: string) => void
  isTesting: boolean
  isConnecting: boolean
  testResult: TestConnectionResult | null
  connectionError: string | null
}

const ENGINES = [
  {
    type: EngineType.EnginePostgres,
    label: "PostgreSQL",
    defaultPort: 5432,
    defaultUser: "postgres",
    defaultDb: "postgres",
    icon: PostgresIcon,
  },
  {
    type: EngineType.EngineMySQL,
    label: "MySQL",
    defaultPort: 3306,
    defaultUser: "root",
    defaultDb: "",
    icon: MySQLIcon,
  },
  {
    type: EngineType.EngineRedis,
    label: "Redis",
    defaultPort: 6379,
    defaultUser: "",
    defaultDb: "0",
    icon: RedisIcon,
  },
  {
    type: EngineType.EngineSQLite,
    label: "SQLite",
    defaultPort: 0,
    defaultUser: "",
    defaultDb: "",
    icon: SQLiteIcon,
  },
]

export const getEnginePlaceholder = (engine: EngineType): string => {
  switch (engine) {
    case EngineType.EngineMySQL:
      return "Local MySQL"
    case EngineType.EngineRedis:
      return "Local Redis"
    case EngineType.EngineSQLite:
      return "Local SQLite"
    case EngineType.EnginePostgres:
    default:
      return "Local PostgreSQL"
  }
}

export const ConnectionModal: React.FC<ConnectionModalProps> = ({
  isOpen,
  onClose,
  config,
  setConfig,
  savedConnections = [],
  onSelectSavedConnection,
  onNewConnection,
  onTest,
  onConnect,
  onSaveOnly,
  onDeleteConnection,
  onRequestDeleteConnection,
  isTesting,
  isConnecting,
  testResult,
  connectionError,
}) => {
  if (!isOpen) return null

  const handleSelectEngine = (engine: EngineType) => {
    const meta = ENGINES.find((e) => e.type === engine)
    if (!meta) return

    setConfig((prev) => {
      const defaultPlaceholders = [
        "Local PostgreSQL",
        "Local MySQL",
        "Local Redis",
        "Local SQLite",
        "PostgreSQL Primary",
        "Production Cluster",
      ]
      const isDefaultName =
        !prev.name || defaultPlaceholders.includes(prev.name.trim())

      return {
        ...prev,
        engine,
        name: isDefaultName ? "" : prev.name,
        port:
          prev.port === 5432 ||
          prev.port === 3306 ||
          prev.port === 6379 ||
          prev.port === 0
            ? meta.defaultPort
            : prev.port,
        user:
          prev.user === "postgres" || prev.user === "root" || prev.user === ""
            ? meta.defaultUser
            : prev.user,
        database:
          prev.database === "postgres" ||
          prev.database === "0" ||
          prev.database === ""
            ? meta.defaultDb
            : prev.database,
      }
    })
  }

  return (
    <div
      className="fixed inset-0 bg-black/65 backdrop-blur-[2px] z-50 flex items-center justify-center p-4 select-none wails-no-drag"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-surface border border-border-base rounded-md shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-border-base bg-elevated/40 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-accent-subtle border border-accent/25 flex items-center justify-center text-accent">
              <Server className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-semibold text-primary">
              Database Connection Manager
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-muted hover:text-primary p-1 rounded hover:bg-hover transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body: Split Pane */}
        <div className="flex-1 flex overflow-hidden min-h-[440px]">
          {/* Left Panel: Saved Connections List */}
          <div className="w-64 border-r border-border-base bg-base flex flex-col shrink-0">
            <div className="p-2.5 border-b border-border-base flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted uppercase tracking-wider font-mono">
                Saved Sources
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {savedConnections.length === 0 ? (
                <div className="p-4 text-center text-muted text-xs">
                  <Database className="w-6 h-6 mx-auto text-muted/40 mb-2" />
                  <p>No saved data sources</p>
                  <p className="text-[10px] text-faint mt-0.5">
                    Click + New to add one
                  </p>
                </div>
              ) : (
                savedConnections.map((conn) => {
                  const isSelected = config.id
                    ? config.id === conn.id
                    : config.name === conn.name
                  return (
                    <div
                      key={conn.id || conn.name}
                      onClick={() =>
                        onSelectSavedConnection && onSelectSavedConnection(conn)
                      }
                      className={`group flex items-center justify-between p-2 rounded cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-elevated border border-border-hover text-primary"
                          : "hover:bg-hover text-secondary"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="p-1 rounded bg-elevated border border-border-base shrink-0 flex items-center justify-center">
                          {getDatabaseBrandIcon(conn.engine, "w-3.5 h-3.5")}
                        </span>
                        <div className="truncate flex-1">
                          <div className="font-medium text-xs truncate text-primary">
                            {conn.name}
                          </div>
                          <div className="text-[10px] font-mono text-muted truncate">
                            {conn.host}:{conn.port}/{conn.database || "default"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {(onRequestDeleteConnection || onDeleteConnection) &&
                          conn.id && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                if (onRequestDeleteConnection) {
                                  onRequestDeleteConnection(conn.id, conn.name)
                                } else if (onDeleteConnection) {
                                  onDeleteConnection(conn.id)
                                }
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1 text-muted hover:text-status-danger hover:bg-hover rounded transition-colors cursor-pointer"
                              title="Delete this data source"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* Right Panel: Connection Configuration Form */}
          <div className="flex-1 flex flex-col bg-surface overflow-y-auto">
            <div className="p-4 space-y-3 text-xs flex-1">
              {/* Engine Picker Cards */}
              <div>
                <label className="block text-[11px] text-muted mb-1.5 font-medium">
                  Database Engine
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {ENGINES.map((item) => {
                    const isSelected =
                      (config.engine || EngineType.EnginePostgres) === item.type
                    const IconComp = item.icon
                    return (
                      <button
                        type="button"
                        key={item.type}
                        onClick={() => handleSelectEngine(item.type)}
                        className={`flex flex-col items-center justify-center p-2.5 rounded border text-center transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-elevated border-accent text-primary shadow-xs"
                            : "bg-base border-border-base hover:border-border-hover text-muted"
                        }`}
                      >
                        <IconComp className="w-6 h-6 mb-1.5" />
                        <span className="text-[11px] font-medium">
                          {item.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-muted mb-1 font-medium">
                  Connection Name
                </label>
                <Input
                  inputSize="md"
                  variant="sans"
                  value={config.name}
                  onChange={(e) =>
                    setConfig({ ...config, name: e.target.value })
                  }
                  placeholder={getEnginePlaceholder(config.engine)}
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[11px] text-muted mb-1 font-medium">
                    Host / Socket
                  </label>
                  <Input
                    inputSize="md"
                    variant="mono"
                    value={config.host}
                    onChange={(e) =>
                      setConfig({ ...config, host: e.target.value })
                    }
                    placeholder="localhost"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted mb-1 font-medium">
                    Port
                  </label>
                  <Input
                    inputSize="md"
                    variant="mono"
                    type="number"
                    value={config.port || ""}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        port: parseInt(e.target.value) || 0,
                      })
                    }
                    placeholder={
                      config.engine === EngineType.EngineMySQL
                        ? "3306"
                        : config.engine === EngineType.EngineRedis
                          ? "6379"
                          : "5432"
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-muted mb-1 font-medium">
                    {config.engine === EngineType.EngineRedis
                      ? "Database Index (0-15)"
                      : "Database"}
                  </label>
                  <Input
                    inputSize="md"
                    variant="mono"
                    value={config.database}
                    onChange={(e) =>
                      setConfig({ ...config, database: e.target.value })
                    }
                    placeholder={
                      config.engine === EngineType.EngineRedis
                        ? "0"
                        : config.engine === EngineType.EngineMySQL
                          ? "main"
                          : "postgres"
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted mb-1 font-medium">
                    Username
                  </label>
                  <Input
                    inputSize="md"
                    variant="mono"
                    value={config.user}
                    onChange={(e) =>
                      setConfig({ ...config, user: e.target.value })
                    }
                    placeholder={
                      config.engine === EngineType.EngineMySQL
                        ? "root"
                        : config.engine === EngineType.EngineRedis
                          ? "(optional)"
                          : "postgres"
                    }
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-muted mb-1 font-medium">
                  Password
                </label>
                <Input
                  inputSize="md"
                  variant="mono"
                  type="password"
                  placeholder={
                    config.id && config.savePassword
                      ? "•••••••• (Stored in OS Keychain)"
                      : "••••••••"
                  }
                  value={config.password || ""}
                  onChange={(e) =>
                    setConfig({ ...config, password: e.target.value })
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-2 items-center pt-1">
                <div>
                  <label className="block text-[11px] text-muted mb-1 font-medium">
                    SSL / TLS Mode
                  </label>
                  <select
                    value={config.sslMode}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        sslMode: e.target.value as SSLMode,
                      })
                    }
                    className="w-full bg-base border border-border-base focus:border-accent rounded px-2.5 h-8 text-xs text-primary outline-none transition-colors"
                  >
                    <option value={SSLMode.SSLModeDisable}>disable</option>
                    <option value={SSLMode.SSLModeRequire}>require</option>
                    <option value={SSLMode.SSLModeVerifyCA}>verify-ca</option>
                    <option value={SSLMode.SSLModeVerifyFull}>
                      verify-full
                    </option>
                  </select>
                </div>
                <div className="pt-4">
                  <label className="flex items-center gap-2 text-[11px] text-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.savePassword}
                      onChange={(e) =>
                        setConfig({ ...config, savePassword: e.target.checked })
                      }
                      className="rounded bg-base border-border-base text-accent focus:ring-0 cursor-pointer"
                    />
                    <span className="flex items-center gap-1">
                      <Shield className="w-3 h-3 text-accent" />
                      <span>Save password in OS Keychain</span>
                    </span>
                  </label>
                </div>
              </div>

              {/* Test connection results banner */}
              {testResult && (
                <div
                  className={`p-2.5 rounded border text-[11px] ${
                    testResult.success
                      ? "bg-status-success-bg border-status-success/30 text-primary"
                      : "bg-status-danger-bg border-status-danger/30 text-status-danger"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-medium">
                    {testResult.success ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-status-success" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-status-danger" />
                    )}
                    <span>
                      {testResult.success
                        ? "Connection Verified"
                        : "Test Failed"}
                    </span>
                    {testResult.latencyMs > 0 && (
                      <span className="font-mono text-[10px] text-muted">
                        ({testResult.latencyMs.toFixed(1)}ms)
                      </span>
                    )}
                  </div>
                  {testResult.version && (
                    <p className="mt-1 text-[10px] font-mono text-secondary line-clamp-2">
                      {testResult.version}
                    </p>
                  )}
                  {!testResult.success && testResult.message && (
                    <p className="mt-1 text-[10px] font-mono text-status-danger break-words">
                      {testResult.message}
                    </p>
                  )}
                </div>
              )}

              {connectionError && !testResult && (
                <div className="p-2.5 rounded border bg-status-danger-bg border-status-danger/30 text-status-danger text-[11px]">
                  <div className="flex items-center gap-1.5 font-medium">
                    <XCircle className="w-3.5 h-3.5 text-status-danger" />
                    <span>Connection Error</span>
                  </div>
                  <p className="mt-1 text-[10px] font-mono break-words">
                    {connectionError}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-3 border-t border-border-base bg-elevated/40 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onTest}
                  isLoading={isTesting}
                  leftIcon={!isTesting ? <Zap className="w-3.5 h-3.5 text-accent" /> : undefined}
                  disabled={isTesting || isConnecting}
                >
                  Test Connection
                </Button>

                {config.id &&
                  (onRequestDeleteConnection || onDeleteConnection) && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => {
                        if (onRequestDeleteConnection) {
                          onRequestDeleteConnection(config.id, config.name)
                        } else if (onDeleteConnection) {
                          onDeleteConnection(config.id)
                        }
                      }}
                      title="Delete connection"
                    >
                      <Trash2 className="w-3.5 h-3.5 hover:text-status-danger" />
                    </Button>
                  )}
              </div>

              <div className="flex items-center gap-2">
                {onSaveOnly && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onSaveOnly}
                    disabled={isConnecting || isTesting}
                    leftIcon={<Save className="w-3.5 h-3.5 text-muted" />}
                    title="Save connection configuration without connecting"
                  >
                    Save
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                >
                  Cancel
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onConnect}
                  isLoading={isConnecting}
                  disabled={isConnecting || isTesting}
                  leftIcon={!isConnecting ? <CheckCircle2 className="w-3.5 h-3.5" /> : undefined}
                >
                  Connect
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
