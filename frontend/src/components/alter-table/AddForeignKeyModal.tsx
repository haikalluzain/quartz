import React, { useState, useMemo, useEffect } from 'react';
import { Key, X, Loader2 } from 'lucide-react';
import { ColumnInfo } from '../../../bindings/quartz/internal/domain/models';
import { isMySQLEngine, generateAddForeignKeySql } from '../../utils/ddlGenerator';
import { SqlPreview } from '../SqlPreview';
import { Button } from '../ui/Button';

interface AddForeignKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaName: string;
  tableName: string;
  columns: ColumnInfo[];
  availableTables?: string[];
  onGetTableColumns?: (tableName: string, schemaName?: string) => Promise<ColumnInfo[]>;
  engine?: string;
  onExecute: (sql: string) => Promise<void>;
}

export const AddForeignKeyModal: React.FC<AddForeignKeyModalProps> = ({
  isOpen,
  onClose,
  schemaName,
  tableName,
  columns,
  availableTables = [],
  onGetTableColumns,
  engine,
  onExecute,
}) => {
  const isMySQL = isMySQLEngine(engine);

  const [localColumn, setLocalColumn] = useState(columns[0]?.name || '');
  const [targetTable, setTargetTable] = useState(availableTables[0] || '');
  const [targetColumn, setTargetColumn] = useState('');
  const [targetColumnsList, setTargetColumnsList] = useState<ColumnInfo[]>([]);
  const [isLoadingTargetCols, setIsLoadingTargetCols] = useState(false);

  const [onDelete, setOnDelete] = useState<'NO ACTION' | 'CASCADE' | 'RESTRICT' | 'SET NULL'>('NO ACTION');
  const [onUpdate, setOnUpdate] = useState<'NO ACTION' | 'CASCADE' | 'RESTRICT' | 'SET NULL'>('NO ACTION');
  const [constraintName, setConstraintName] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize defaults
  useEffect(() => {
    if (isOpen) {
      const initialLocal = columns[0]?.name || '';
      setLocalColumn(initialLocal);
      const initialTarget = availableTables.find((t) => t !== tableName) || availableTables[0] || '';
      setTargetTable(initialTarget);
      setConstraintName(`fk_${tableName}_${initialLocal}`);
      setError(null);
    }
  }, [isOpen, tableName, columns, availableTables]);

  // Fetch target table columns on target table change
  useEffect(() => {
    if (!isOpen || !targetTable || !onGetTableColumns) return;
    let active = true;
    setIsLoadingTargetCols(true);
    onGetTableColumns(targetTable, schemaName)
      .then((cols) => {
        if (active) {
          setTargetColumnsList(cols);
          const pkCol = cols.find((c) => c.isPrimaryKey)?.name || cols[0]?.name || 'id';
          setTargetColumn(pkCol);
        }
      })
      .catch(() => {
        if (active) {
          setTargetColumnsList([]);
          setTargetColumn('id');
        }
      })
      .finally(() => {
        if (active) setIsLoadingTargetCols(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, targetTable, schemaName, onGetTableColumns]);

  const sql = useMemo(() => {
    if (!localColumn || !targetTable || !targetColumn) return '';
    return generateAddForeignKeySql({
      schema: schemaName,
      table: tableName,
      columns: [localColumn],
      targetSchema: schemaName,
      targetTable,
      targetColumns: [targetColumn],
      constraintName: constraintName.trim() || undefined,
      onDelete,
      onUpdate,
      isMySQL,
    });
  }, [schemaName, tableName, localColumn, targetTable, targetColumn, constraintName, onDelete, onUpdate, isMySQL]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sql) return;
    setIsExecuting(true);
    setError(null);
    try {
      await onExecute(sql);
      onClose();
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/65 backdrop-blur-xs p-4 flex justify-center items-start sm:items-center animate-in fade-in duration-100 font-sans">
      <div className="bg-surface border border-border-base rounded-md shadow-2xl w-full max-w-lg overflow-hidden flex flex-col animate-in zoom-in-95 duration-100 my-auto">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border-base bg-elevated/40">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-[#7A9BB8]" />
            <span className="text-xs font-semibold text-primary">
              Add Foreign Key to {schemaName ? `${schemaName}.` : ''}{tableName}
            </span>
          </div>
          <button
            onClick={onClose}
            disabled={isExecuting}
            className="p-1 rounded text-muted hover:text-primary hover:bg-hover transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          <div className="space-y-1">
            <label className="text-[11px] font-mono text-secondary">Constraint Name (Optional)</label>
            <input
              type="text"
              value={constraintName}
              onChange={(e) => setConstraintName(e.target.value)}
              placeholder={`fk_${tableName}_${localColumn}`}
              className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-secondary">Local Column (Source) *</label>
              <select
                value={localColumn}
                onChange={(e) => {
                  setLocalColumn(e.target.value);
                  setConstraintName(`fk_${tableName}_${e.target.value}`);
                }}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
              >
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.dataType})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-secondary">Referenced Table (Target) *</label>
              {availableTables.length > 0 ? (
                <select
                  value={targetTable}
                  onChange={(e) => setTargetTable(e.target.value)}
                  className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
                >
                  {availableTables.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={targetTable}
                  onChange={(e) => setTargetTable(e.target.value)}
                  placeholder="e.g. users"
                  className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
                />
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-mono text-secondary flex items-center justify-between">
              <span>Referenced Column (Target) *</span>
              {isLoadingTargetCols && (
                <span className="text-[10px] text-accent flex items-center gap-1 font-mono">
                  <Loader2 className="w-2.5 h-2.5 animate-spin" /> Loading columns...
                </span>
              )}
            </label>
            {targetColumnsList.length > 0 ? (
              <select
                value={targetColumn}
                onChange={(e) => setTargetColumn(e.target.value)}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
              >
                {targetColumnsList.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.dataType}) {c.isPrimaryKey ? '🔑 PK' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                required
                value={targetColumn}
                onChange={(e) => setTargetColumn(e.target.value)}
                placeholder="e.g. id"
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-secondary">ON DELETE Action</label>
              <select
                value={onDelete}
                onChange={(e) => setOnDelete(e.target.value as any)}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
              >
                <option value="NO ACTION">NO ACTION (default)</option>
                <option value="CASCADE">CASCADE (Delete related rows)</option>
                <option value="RESTRICT">RESTRICT (Block delete)</option>
                <option value="SET NULL">SET NULL</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-secondary">ON UPDATE Action</label>
              <select
                value={onUpdate}
                onChange={(e) => setOnUpdate(e.target.value as any)}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
              >
                <option value="NO ACTION">NO ACTION (default)</option>
                <option value="CASCADE">CASCADE (Update related rows)</option>
                <option value="RESTRICT">RESTRICT (Block update)</option>
                <option value="SET NULL">SET NULL</option>
              </select>
            </div>
          </div>

          <SqlPreview sql={sql} isMySQL={isMySQL} />

          {error && (
            <div className="p-2.5 rounded bg-status-danger-bg border border-status-danger/30 text-status-danger text-xs font-mono">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-base">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              disabled={isExecuting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={isExecuting || !sql}
              isLoading={isExecuting}
            >
              Add Foreign Key
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
