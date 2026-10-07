import React, { useState, useMemo, useEffect } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { isMySQLEngine, generateAddCheckSql } from '../../utils/ddlGenerator';
import { SqlPreview } from '../SqlPreview';
import { Button } from '../ui/Button';

interface AddCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaName: string;
  tableName: string;
  engine?: string;
  onExecute: (sql: string) => Promise<void>;
}

export const AddCheckModal: React.FC<AddCheckModalProps> = ({
  isOpen,
  onClose,
  schemaName,
  tableName,
  engine,
  onExecute,
}) => {
  const isMySQL = isMySQLEngine(engine);
  const [constraintName, setConstraintName] = useState('');
  const [checkExpression, setCheckExpression] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setConstraintName('');
      setCheckExpression('');
      setError(null);
    }
  }, [isOpen]);

  const sql = useMemo(() => {
    if (!checkExpression.trim()) return '';
    return generateAddCheckSql({
      schema: schemaName,
      table: tableName,
      constraintName: constraintName.trim() || undefined,
      checkExpression: checkExpression.trim(),
      isMySQL,
    });
  }, [schemaName, tableName, constraintName, checkExpression, isMySQL]);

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
            <CheckCircle2 className="w-4 h-4 text-status-success" />
            <span className="text-xs font-semibold text-primary">
              Add Check Constraint to {schemaName ? `${schemaName}.` : ''}{tableName}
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
              placeholder={`chk_${tableName}_condition`}
              className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-mono text-secondary">Check Expression *</label>
            <textarea
              required
              rows={3}
              value={checkExpression}
              onChange={(e) => setCheckExpression(e.target.value)}
              placeholder="e.g. price > 0 AND quantity >= 0"
              className="w-full bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 py-1.5 outline-none font-mono resize-none"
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
              disabled={isExecuting || !checkExpression.trim()}
              isLoading={isExecuting}
            >
              Add Check
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
