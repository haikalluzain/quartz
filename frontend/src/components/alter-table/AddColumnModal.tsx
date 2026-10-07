import React, { useState, useMemo, useEffect } from 'react';
import { Table, X } from 'lucide-react';
import { isMySQLEngine, generateAddColumnSql } from '../../utils/ddlGenerator';
import { TypeConfig, buildFormattedDataType } from '../../utils/columnTypeConfig';
import { DataTypeConfigurator } from './DataTypeConfigurator';
import { DefaultValueConfigurator } from './DefaultValueConfigurator';
import { SqlPreview } from '../SqlPreview';
import { Button } from '../ui/Button';

interface AddColumnModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaName: string;
  tableName: string;
  engine?: string;
  onExecute: (sql: string) => Promise<void>;
}

export const AddColumnModal: React.FC<AddColumnModalProps> = ({
  isOpen,
  onClose,
  schemaName,
  tableName,
  engine,
  onExecute,
}) => {
  const isMySQL = isMySQLEngine(engine);

  const [columnName, setColumnName] = useState('');
  const [typeConfig, setTypeConfig] = useState<TypeConfig>({ baseType: 'varchar', length: 255 });
  const [isNullable, setIsNullable] = useState(true);
  const [defaultValue, setDefaultValue] = useState('');
  const [isAutoIncrement, setIsAutoIncrement] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setColumnName('');
      setTypeConfig({ baseType: 'varchar', length: 255 });
      setIsNullable(true);
      setDefaultValue('');
      setIsAutoIncrement(false);
      setError(null);
    }
  }, [isOpen]);

  const { dataType, onUpdateClause } = useMemo(() => {
    return buildFormattedDataType(typeConfig, isMySQL);
  }, [typeConfig, isMySQL]);

  const sql = useMemo(() => {
    if (!columnName.trim() || !dataType.trim()) return '';
    return generateAddColumnSql({
      schema: schemaName,
      table: tableName,
      columnName: columnName.trim(),
      dataType: dataType.trim(),
      isNullable,
      defaultValue: defaultValue.trim() || undefined,
      isAutoIncrement,
      onUpdateClause,
      isMySQL,
    });
  }, [schemaName, tableName, columnName, dataType, isNullable, defaultValue, isAutoIncrement, onUpdateClause, isMySQL]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!columnName.trim() || !sql) return;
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
      <div className="bg-surface border border-border-base rounded-md shadow-2xl w-full max-w-lg overflow-visible flex flex-col animate-in zoom-in-95 duration-100 my-auto">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border-base bg-elevated/40 rounded-t-md">
          <div className="flex items-center gap-2">
            <Table className="w-4 h-4 text-accent" />
            <span className="text-xs font-semibold text-primary">
              Add Column to {schemaName ? `${schemaName}.` : ''}{tableName}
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
            <label className="text-[11px] font-mono text-secondary">Column Name *</label>
            <input
              type="text"
              required
              autoFocus
              value={columnName}
              onChange={(e) => setColumnName(e.target.value)}
              placeholder="e.g. status"
              className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
            />
          </div>

          <DataTypeConfigurator
            config={typeConfig}
            onChange={setTypeConfig}
            isMySQL={isMySQL}
          />

          <DefaultValueConfigurator
            baseType={typeConfig.baseType}
            value={defaultValue}
            onChange={setDefaultValue}
            isMySQL={isMySQL}
            disabled={isAutoIncrement}
          />

          <div className="space-y-2 pt-0.5">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="add-nullable-chk"
                checked={isNullable}
                onChange={(e) => setIsNullable(e.target.checked)}
                className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
              />
              <label htmlFor="add-nullable-chk" className="text-xs text-primary select-none cursor-pointer">
                Nullable (Allow NULL values)
              </label>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="add-autoinc-chk"
                checked={isAutoIncrement}
                onChange={(e) => {
                  setIsAutoIncrement(e.target.checked);
                  if (e.target.checked) {
                    setIsNullable(false);
                    setDefaultValue('');
                  }
                }}
                className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
              />
              <label htmlFor="add-autoinc-chk" className="text-xs text-accent select-none cursor-pointer font-medium">
                {isMySQL ? 'AUTO_INCREMENT' : 'Identity (Auto Increment)'}
              </label>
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
              disabled={isExecuting || !columnName.trim()}
              isLoading={isExecuting}
            >
              Add Column
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
