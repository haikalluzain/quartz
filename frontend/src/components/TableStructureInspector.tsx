import React, { useState, useEffect } from "react"
import {
  Table,
  Key,
  Zap,
  CheckCircle2,
  FileCode,
  Copy,
  Check,
  Loader2,
  Plus,
  Pencil,
} from "lucide-react"
import {
  TableDetails,
  ColumnInfo,
} from "../../bindings/quartz/internal/domain/models"
import {
  AddColumnModal,
  EditColumnModal,
  AddPrimaryKeyModal,
  AddForeignKeyModal,
  AddIndexModal,
  AddCheckModal,
  RenameTableModal,
} from "./alter-table"
import { ConfirmModal } from "./ConfirmModal"
import { Button } from "./ui/Button"
import { Tabs } from "./ui/Tabs"
import {
  isMySQLEngine,
  generateDropColumnSql,
  generateDropIndexSql,
  generateDropConstraintSql,
} from "../utils/ddlGenerator"
import { copyToClipboard } from "../utils/clipboard"
import {
  ColumnsSubTab,
  KeysSubTab,
  IndexesSubTab,
  ChecksSubTab,
  DdlSubTab,
} from "./table-inspector"

interface TableStructureInspectorProps {
  tableName: string
  schemaName: string
  details: TableDetails | null
  isLoading?: boolean
  initialTab?: "columns" | "keys" | "indexes" | "checks" | "ddl"
  onExecuteAlteration?: (sql: string) => Promise<void>
  onRenameTable?: (sql: string, newTableName: string) => Promise<void>
  availableTables?: string[]
  onGetTableColumns?: (
    tableName: string,
    schemaName?: string,
  ) => Promise<ColumnInfo[]>
  engine?: string
}

export const TableStructureInspector: React.FC<
  TableStructureInspectorProps
> = ({
  tableName,
  schemaName,
  details,
  isLoading = false,
  initialTab = "columns",
  onExecuteAlteration,
  onRenameTable,
  availableTables,
  onGetTableColumns,
  engine,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<
    "columns" | "keys" | "indexes" | "checks" | "ddl"
  >(initialTab)
  const [copied, setCopied] = useState(false)

  // Alter Table Modals State
  const [isAddColumnOpen, setIsAddColumnOpen] = useState(false)
  const [editingColumn, setEditingColumn] = useState<ColumnInfo | null>(null)
  const [isAddPrimaryKeyOpen, setIsAddPrimaryKeyOpen] = useState(false)
  const [isAddForeignKeyOpen, setIsAddForeignKeyOpen] = useState(false)
  const [isAddIndexOpen, setIsAddIndexOpen] = useState(false)
  const [isAddCheckOpen, setIsAddCheckOpen] = useState(false)
  const [isRenameTableOpen, setIsRenameTableOpen] = useState(false)

  // Destructive Confirmation Modal State
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean
    title: string
    message: string
    sql: string
    onConfirm: () => Promise<void>
  } | null>(null)

  useEffect(() => {
    if (initialTab) {
      setActiveSubTab(initialTab)
    }
  }, [initialTab])

  const columns = details?.columns || []
  const constraints = details?.constraints || []
  const indexes = details?.indexes || []
  const isMySQL = isMySQLEngine(engine)
  const ddl =
    details?.ddl ||
    (isMySQL
      ? `-- Introspecting DDL for \`${schemaName}\`.\`${tableName}\`...\nSELECT * FROM \`${schemaName}\`.\`${tableName}\`;`
      : `-- Introspecting DDL for ${schemaName}.${tableName}...\nSELECT * FROM "${schemaName}"."${tableName}";`)

  const keyConstraints = constraints.filter(
    (c) =>
      c.type === "PRIMARY KEY" ||
      c.type === "FOREIGN KEY" ||
      c.type === "UNIQUE",
  )
  const checkConstraints = constraints.filter((c) => c.type === "CHECK")
  const hasPrimaryKey = keyConstraints.some((c) => c.type === "PRIMARY KEY")

  const handleCopyDdl = async () => {
    if (!ddl) return
    const success = await copyToClipboard(ddl)
    if (success) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleDropColumn = (colName: string) => {
    const sql = generateDropColumnSql(schemaName, tableName, colName, isMySQL)
    setConfirmConfig({
      isOpen: true,
      title: "Drop Column",
      message: `Are you sure you want to permanently delete column "${colName}" from table "${schemaName ? `${schemaName}.` : ""}${tableName}"? This action cannot be undone.`,
      sql,
      onConfirm: async () => {
        if (onExecuteAlteration) {
          await onExecuteAlteration(sql)
        }
      },
    })
  }

  const handleDropIndex = (idxName: string) => {
    const sql = generateDropIndexSql(schemaName, tableName, idxName, isMySQL)
    setConfirmConfig({
      isOpen: true,
      title: "Drop Index",
      message: `Are you sure you want to drop index "${idxName}"? Queries utilizing this index may experience performance degradation.`,
      sql,
      onConfirm: async () => {
        if (onExecuteAlteration) {
          await onExecuteAlteration(sql)
        }
      },
    })
  }

  const handleDropConstraint = (
    constraintName: string,
    constraintType: string,
  ) => {
    const sql = generateDropConstraintSql(
      schemaName,
      tableName,
      constraintName,
      constraintType,
      isMySQL,
    )
    setConfirmConfig({
      isOpen: true,
      title: `Drop ${constraintType}`,
      message: `Are you sure you want to drop constraint "${constraintName}" from "${schemaName ? `${schemaName}.` : ""}${tableName}"?`,
      sql,
      onConfirm: async () => {
        if (onExecuteAlteration) {
          await onExecuteAlteration(sql)
        }
      },
    })
  }

  return (
    <div className="flex-1 flex flex-col bg-base overflow-hidden select-none">
      {/* Table Summary Header Banner */}
      <div className="p-3.5 border-b border-border-base bg-surface flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-[rgba(79,163,156,0.12)] border border-[rgba(79,163,156,0.28)] flex items-center justify-center text-accent">
            <Table className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-primary">
                {tableName}
              </span>
              {onRenameTable && (
                <button
                  onClick={() => setIsRenameTableOpen(true)}
                  className="p-1 text-muted hover:text-accent rounded transition cursor-pointer"
                  title="Rename table"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
              {schemaName && (
                <span className="px-1.5 py-0.2 rounded bg-hover text-muted font-mono text-[10px] border border-border-base">
                  {schemaName}
                </span>
              )}
              {details?.table?.type &&
                details.table.type.toUpperCase() !== "BASE TABLE" &&
                details.table.type.toLowerCase() !== "table" && (
                  <span className="px-1.5 py-0.2 rounded bg-[rgba(126,159,133,0.12)] text-status-success text-[10px] font-medium border border-[rgba(126,159,133,0.25)]">
                    {details.table.type}
                  </span>
                )}
              {isLoading && (
                <span className="flex items-center gap-1 text-[10px] text-accent font-mono">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Loading schema...</span>
                </span>
              )}
            </div>
            <div className="text-[11px] text-muted flex items-center gap-3 mt-0.5 font-mono">
              <span>{columns.length} Columns</span>
              <span>•</span>
              <span>
                {(details?.table?.estimatedRowCount ?? 0).toLocaleString()} Rows
                (est)
              </span>
              <span>•</span>
              <span>{details?.table?.totalSizePretty || "0 bytes"} Size</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeSubTab === "columns" && onExecuteAlteration && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsAddColumnOpen(true)}
              leftIcon={<Plus className="w-3.5 h-3.5 text-accent" />}
            >
              Add Column
            </Button>
          )}

          {activeSubTab === "keys" && onExecuteAlteration && (
            <div className="flex items-center gap-2">
              {!hasPrimaryKey && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsAddPrimaryKeyOpen(true)}
                  leftIcon={<Plus className="w-3.5 h-3.5 text-status-warning" />}
                >
                  Add Primary Key
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsAddForeignKeyOpen(true)}
                leftIcon={<Plus className="w-3.5 h-3.5 text-status-info" />}
              >
                Add Foreign Key
              </Button>
            </div>
          )}

          {activeSubTab === "indexes" && onExecuteAlteration && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsAddIndexOpen(true)}
              leftIcon={<Plus className="w-3.5 h-3.5 text-accent" />}
            >
              Add Index
            </Button>
          )}

          {activeSubTab === "checks" && onExecuteAlteration && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsAddCheckOpen(true)}
              leftIcon={<Plus className="w-3.5 h-3.5 text-accent" />}
            >
              Add Check
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyDdl}
            leftIcon={
              copied ? (
                <Check className="w-3.5 h-3.5 text-status-success" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-accent" />
              )
            }
          >
            {copied ? "Copied DDL" : "Copy DDL"}
          </Button>
        </div>
      </div>

      {/* Sub-Tabs Navigation Strip */}
      <Tabs
        variant="pill"
        activeId={activeSubTab}
        onSelect={(id) =>
          setActiveSubTab(
            id as "columns" | "keys" | "indexes" | "checks" | "ddl",
          )
        }
        className="h-9"
        items={[
          {
            id: "columns",
            label: "Columns",
            icon: <Table className="w-3.5 h-3.5" />,
          },
          {
            id: "keys",
            label: `Keys (${keyConstraints.length})`,
            icon: <Key className="w-3.5 h-3.5" />,
          },
          {
            id: "indexes",
            label: `Indexes (${indexes.length})`,
            icon: <Zap className="w-3.5 h-3.5" />,
          },
          {
            id: "checks",
            label: `Checks (${checkConstraints.length})`,
            icon: <CheckCircle2 className="w-3.5 h-3.5" />,
          },
          {
            id: "ddl",
            label: "DDL Script",
            icon: <FileCode className="w-3.5 h-3.5" />,
          },
        ]}
      />

      {/* Sub-Tabs Content */}
      {activeSubTab === "columns" && (
        <ColumnsSubTab
          columns={columns}
          isLoading={isLoading}
          onExecuteAlteration={onExecuteAlteration}
          onEditColumn={(col) => setEditingColumn(col)}
          onDropColumn={handleDropColumn}
        />
      )}

      {activeSubTab === "keys" && (
        <KeysSubTab
          keyConstraints={keyConstraints}
          isLoading={isLoading}
          onExecuteAlteration={onExecuteAlteration}
          onDropConstraint={handleDropConstraint}
        />
      )}

      {activeSubTab === "indexes" && (
        <IndexesSubTab
          indexes={indexes}
          isLoading={isLoading}
          onExecuteAlteration={onExecuteAlteration}
          onDropIndex={handleDropIndex}
        />
      )}

      {activeSubTab === "checks" && (
        <ChecksSubTab
          checkConstraints={checkConstraints}
          isLoading={isLoading}
          onExecuteAlteration={onExecuteAlteration}
          onDropConstraint={handleDropConstraint}
        />
      )}

      {activeSubTab === "ddl" && (
        <DdlSubTab ddl={ddl} engine={engine} />
      )}

      {/* Modals */}
      {onExecuteAlteration && (
        <>
          <AddColumnModal
            isOpen={isAddColumnOpen}
            onClose={() => setIsAddColumnOpen(false)}
            schemaName={schemaName}
            tableName={tableName}
            engine={engine}
            onExecute={onExecuteAlteration}
          />
          {editingColumn && (
            <EditColumnModal
              key={`${editingColumn.name}-${editingColumn.ordinalPosition || ''}`}
              isOpen={true}
              onClose={() => setEditingColumn(null)}
              schemaName={schemaName}
              tableName={tableName}
              column={editingColumn}
              engine={engine}
              onExecute={onExecuteAlteration}
            />
          )}
          <AddPrimaryKeyModal
            isOpen={isAddPrimaryKeyOpen}
            onClose={() => setIsAddPrimaryKeyOpen(false)}
            schemaName={schemaName}
            tableName={tableName}
            columns={columns}
            engine={engine}
            onExecute={onExecuteAlteration}
          />
          <AddForeignKeyModal
            isOpen={isAddForeignKeyOpen}
            onClose={() => setIsAddForeignKeyOpen(false)}
            schemaName={schemaName}
            tableName={tableName}
            columns={columns}
            availableTables={availableTables}
            onGetTableColumns={onGetTableColumns}
            engine={engine}
            onExecute={onExecuteAlteration}
          />
          <AddIndexModal
            isOpen={isAddIndexOpen}
            onClose={() => setIsAddIndexOpen(false)}
            schemaName={schemaName}
            tableName={tableName}
            columns={columns}
            engine={engine}
            onExecute={onExecuteAlteration}
          />
          <AddCheckModal
            isOpen={isAddCheckOpen}
            onClose={() => setIsAddCheckOpen(false)}
            schemaName={schemaName}
            tableName={tableName}
            engine={engine}
            onExecute={onExecuteAlteration}
          />
        </>
      )}

      {onRenameTable && (
        <RenameTableModal
          isOpen={isRenameTableOpen}
          onClose={() => setIsRenameTableOpen(false)}
          schemaName={schemaName}
          tableName={tableName}
          engine={engine}
          onExecute={onRenameTable}
        />
      )}

      {confirmConfig && (
        <ConfirmModal
          isOpen={confirmConfig.isOpen}
          onClose={() => setConfirmConfig(null)}
          title={confirmConfig.title}
          message={confirmConfig.message}
          sqlPreview={confirmConfig.sql}
          confirmLabel="Execute Alteration"
          danger={true}
          onConfirm={confirmConfig.onConfirm}
        />
      )}
    </div>
  )
}
