import React, { useState, useMemo, useEffect } from 'react';
import { Zap, X } from 'lucide-react';
import { ColumnInfo } from '../../../bindings/quartz/internal/domain/models';
import { isMySQLEngine, generateAddIndexSql } from '../../utils/ddlGenerator';
import { SqlPreview } from '../SqlPreview';
import { Button } from '../ui/Button';

interface AddIndexModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaName: string;
  tableName: string;
  columns: ColumnInfo[];
  engine?: string;
  onExecute: (sql: string) => Promise<void>;
}

export const AddIndexModal: React.FC<AddIndexModalProps> = ({
  isOpen,
  onClose,
  schemaName,
  tableName,
  columns,
  engine,
  onExecute,
}) => {
  const isMySQL = isMySQLEngine(engine);
  const [indexName, setIndexName] = useState('');
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [method, setMethod] = useState(isMySQL ? 'BTREE' : 'btree');
  const [isUnique, setIsUnique] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const initCol = columns[0]?.name ? [columns[0].name] : [];
      setSelectedColumns(initCol);
      setIndexName(initCol[0] ? `idx_${tableName}_${initCol[0]}` : `idx_${tableName}`);
      setMethod(isMySQL ? 'BTREE' : 'btree');
      setIsUnique(false);
      setError(null);
    }
  }, [isOpen, tableName, columns, isMySQL]);

  const toggleColumn = (colName: string) => {
    setSelectedColumns((prev) => {
      const next = prev.includes(colName) ? prev.filter((c) => c !== colName) : [...prev, colName];
      if (next.length > 0 && (!indexName || indexName.startsWith(`idx_${tableName}`))) {
        setIndexName(`idx_${tableName}_${next.join('_')}`);
      }
      return next;
    });
  };

  const effectiveIndexName = indexName.trim() || (selectedColumns.length > 0 ? `idx_${tableName}_${selectedColumns.join('_')}` : '');

  const sql = useMemo(() => {
    if (selectedColumns.length === 0 || !effectiveIndexName) return '';
    return generateAddIndexSql({
      schema: schemaName,
      table: tableName,
      indexName: effectiveIndexName,
      columns: selectedColumns,
      method,
      isUnique,
      isMySQL,
    });
  }, [schemaName, tableName, effectiveIndexName, selectedColumns, method, isUnique, isMySQL]);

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
            <Zap className="w-4 h-4 text-accent" />
            <span className="text-xs font-semibold text-primary">
              Add Index on {schemaName ? `${schemaName}.` : ''}{tableName}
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
          <div className="grid grid-cols-2 gap-3 items-center">
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-secondary">Index Name *</label>
              <input
                type="text"
                required
                value={indexName}
                onChange={(e) => setIndexName(e.target.value)}
                placeholder={`idx_${tableName}_col`}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-secondary">Index Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
              >
                {isMySQL ? (
                  <>
                    <option value="BTREE">BTREE (default)</option>
                    <option value="HASH">HASH</option>
                    <option value="FULLTEXT">FULLTEXT</option>
                    <option value="SPATIAL">SPATIAL</option>
                  </>
                ) : (
                  <>
                    <option value="btree">btree (default)</option>
                    <option value="hash">hash</option>
                    <option value="gin">gin (JSONB/Fulltext/Arrays)</option>
                    <option value="gist">gist</option>
                    <option value="brin">brin (time-series/large tables)</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-mono text-secondary">
                Index Columns (Select 1 or more for composite index):
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  id="unique-idx-chk"
                  checked={isUnique}
                  onChange={(e) => setIsUnique(e.target.checked)}
                  className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
                />
                <label htmlFor="unique-idx-chk" className="text-xs text-primary select-none cursor-pointer">
                  Unique Index
                </label>
              </div>
            </div>

            <div className="p-2.5 rounded bg-base border border-border-base max-h-44 overflow-y-auto space-y-1.5">
              {columns.map((c) => {
                const isChecked = selectedColumns.includes(c.name);
                const orderIdx = selectedColumns.indexOf(c.name);
                return (
                  <div
                    key={c.name}
                    onClick={() => toggleColumn(c.name)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded cursor-pointer transition border text-xs font-mono ${
                      isChecked
                        ? 'bg-[rgba(79,163,156,0.12)] border-[rgba(79,163,156,0.35)] text-primary'
                        : 'bg-surface border-[#22211E] text-muted hover:text-primary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {}}
                        className="accent-[#4FA39C] cursor-pointer"
                      />
                      <span>{c.name}</span>
                      <span className="text-[10px] text-faint">({c.dataType})</span>
                    </div>
                    {isChecked && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#4FA39C]/20 text-accent font-bold">
                        Key #{orderIdx + 1}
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
              disabled={isExecuting || !sql}
              isLoading={isExecuting}
            >
              Create Index
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
