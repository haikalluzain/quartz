import React, { useState, useMemo, useEffect } from 'react';
import { Key, X } from 'lucide-react';
import { ColumnInfo } from '../../../bindings/quartz/internal/domain/models';
import { isMySQLEngine, generateAddPrimaryKeySql } from '../../utils/ddlGenerator';
import { SqlPreview } from '../SqlPreview';
import { Button } from '../ui/Button';

interface AddPrimaryKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaName: string;
  tableName: string;
  columns: ColumnInfo[];
  engine?: string;
  onExecute: (sql: string) => Promise<void>;
}

export const AddPrimaryKeyModal: React.FC<AddPrimaryKeyModalProps> = ({
  isOpen,
  onClose,
  schemaName,
  tableName,
  columns,
  engine,
  onExecute,
}) => {
  const isMySQL = isMySQLEngine(engine);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [constraintName, setConstraintName] = useState(`pk_${tableName}`);
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedColumns(columns[0] ? [columns[0].name] : []);
      setConstraintName(`pk_${tableName}`);
      setError(null);
    }
  }, [isOpen, tableName, columns]);

  const toggleColumn = (colName: string) => {
    setSelectedColumns((prev) =>
      prev.includes(colName) ? prev.filter((c) => c !== colName) : [...prev, colName]
    );
  };

  const sql = useMemo(() => {
    if (selectedColumns.length === 0) return '';
    return generateAddPrimaryKeySql({
      schema: schemaName,
      table: tableName,
      columns: selectedColumns,
      constraintName: constraintName.trim() || undefined,
      isMySQL,
    });
  }, [schemaName, tableName, selectedColumns, constraintName, isMySQL]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedColumns.length === 0 || !sql) return;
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
            <Key className="w-4 h-4 text-status-warning" />
            <span className="text-xs font-semibold text-primary">
              Add Primary Key to {schemaName ? `${schemaName}.` : ''}{tableName}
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
          {!isMySQL && (
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-secondary">Constraint Name (Optional)</label>
              <input
                type="text"
                value={constraintName}
                onChange={(e) => setConstraintName(e.target.value)}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono text-secondary">
              Select Key Columns (Click to toggle order):
            </label>
            <div className="p-2.5 rounded bg-base border border-border-base max-h-48 overflow-y-auto space-y-1.5">
              {columns.map((c) => {
                const isChecked = selectedColumns.includes(c.name);
                const orderIdx = selectedColumns.indexOf(c.name);
                return (
                  <div
                    key={c.name}
                    onClick={() => toggleColumn(c.name)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded cursor-pointer transition border text-xs font-mono ${
                      isChecked
                        ? 'bg-[rgba(196,164,112,0.12)] border-[rgba(196,164,112,0.35)] text-primary'
                        : 'bg-surface border-[#22211E] text-muted hover:text-primary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {}}
                        className="accent-[#C4A470] cursor-pointer"
                      />
                      <span>{c.name}</span>
                      <span className="text-[10px] text-faint">({c.dataType})</span>
                    </div>
                    {isChecked && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#C4A470]/20 text-status-warning font-bold">
                        #{orderIdx + 1}
                      </span>
                    )}
                  </div>
                );
              })}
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
              disabled={isExecuting || selectedColumns.length === 0}
              isLoading={isExecuting}
            >
              Add Primary Key
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
