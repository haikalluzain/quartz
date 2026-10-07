import React, { useState, useMemo, useEffect } from 'react';
import { Pencil, X } from 'lucide-react';
import { isMySQLEngine, generateRenameTableSql } from '../../utils/ddlGenerator';
import { SqlPreview } from '../SqlPreview';
import { Button } from '../ui/Button';

interface RenameTableModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaName: string;
  tableName: string;
  engine?: string;
  onExecute: (sql: string, newTableName: string) => Promise<void>;
}

export const RenameTableModal: React.FC<RenameTableModalProps> = ({
  isOpen,
  onClose,
  schemaName,
  tableName,
  engine,
  onExecute,
}) => {
  const isMySQL = isMySQLEngine(engine);
  const [newTableName, setNewTableName] = useState(tableName);
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNewTableName(tableName);
      setError(null);
    }
  }, [isOpen, tableName]);

  const sql = useMemo(() => {
    const trimmed = newTableName.trim();
    if (!trimmed || trimmed === tableName) return '';
    return generateRenameTableSql(schemaName, tableName, trimmed, isMySQL);
  }, [schemaName, tableName, newTableName, isMySQL]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTableName.trim();
    if (!trimmed || trimmed === tableName || !sql) return;
    setIsExecuting(true);
    setError(null);
    try {
      await onExecute(sql, trimmed);
      onClose();
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/65 backdrop-blur-xs p-4 flex justify-center items-start sm:items-center animate-in fade-in duration-100 font-sans">
      <div className="bg-surface border border-border-base rounded-md shadow-2xl w-full max-w-md overflow-hidden flex flex-col animate-in zoom-in-95 duration-100 my-auto">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border-base bg-elevated/40">
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 text-accent" />
            <span className="text-xs font-semibold text-primary">Rename Table</span>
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
            <label className="text-[11px] font-mono text-secondary">New Table Name *</label>
            <input
              type="text"
              required
              autoFocus
              value={newTableName}
              onChange={(e) => setNewTableName(e.target.value)}
              placeholder="e.g. app_users"
              className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
            />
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
              Rename Table
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
