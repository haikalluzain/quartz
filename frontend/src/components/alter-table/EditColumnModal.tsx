import React, { useState, useMemo, useEffect } from 'react';
import { Pencil, X, AlertTriangle } from 'lucide-react';
import { ColumnInfo } from '../../../bindings/quartz/internal/domain/models';
import { isMySQLEngine, generateEditColumnSql } from '../../utils/ddlGenerator';
import {
  TypeConfig,
  parseDataType,
  hasMySQLOnUpdate,
  buildFormattedDataType,
  isSameDataType,
} from '../../utils/columnTypeConfig';
import { DataTypeConfigurator } from './DataTypeConfigurator';
import { DefaultValueConfigurator } from './DefaultValueConfigurator';
import { SqlPreview } from '../SqlPreview';
import { Button } from '../ui/Button';

interface EditColumnModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaName: string;
  tableName: string;
  column: ColumnInfo | null;
  engine?: string;
  onExecute: (sql: string) => Promise<void>;
}

export const EditColumnModal: React.FC<EditColumnModalProps> = ({
  isOpen,
  onClose,
  schemaName,
  tableName,
  column,
  engine,
  onExecute,
}) => {
  const isMySQL = isMySQLEngine(engine);

  const [columnName, setColumnName] = useState(() => column?.name || '');
  const [typeConfig, setTypeConfig] = useState<TypeConfig>(() =>
    column ? parseDataType(column.dataType, isMySQL, column.extra) : { baseType: 'varchar' }
  );
  const [isNullable, setIsNullable] = useState(() => column?.isNullable ?? true);
  const [defaultValue, setDefaultValue] = useState(() => column?.defaultValue || '');
  const [customUsing, setCustomUsing] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Synchronous state synchronization when column changes to eliminate any stale frame
  const [prevColumnKey, setPrevColumnKey] = useState(() => (column ? `${column.name}-${column.ordinalPosition || ''}` : ''));
  const currentColumnKey = column ? `${column.name}-${column.ordinalPosition || ''}` : '';
  if (column && currentColumnKey !== prevColumnKey) {
    setPrevColumnKey(currentColumnKey);
    setColumnName(column.name);
    setTypeConfig(parseDataType(column.dataType, isMySQL, column.extra));
    setIsNullable(column.isNullable);
    setDefaultValue(column.defaultValue || '');
    setCustomUsing('');
    setError(null);
  }

  useEffect(() => {
    if (column && isOpen) {
      setColumnName(column.name);
      const parsed = parseDataType(column.dataType, isMySQL, column.extra);
      setTypeConfig(parsed);
      setIsNullable(column.isNullable);
      setDefaultValue(column.defaultValue || '');
      setCustomUsing('');
      setError(null);
    }
  }, [column, isOpen, isMySQL]);

  const { dataType, onUpdateClause } = useMemo(() => {
    return buildFormattedDataType(typeConfig, isMySQL);
  }, [typeConfig, isMySQL]);

  const { statements, fullSql } = useMemo(() => {
    if (!column || !columnName.trim() || !dataType.trim()) {
      return { statements: [], fullSql: '' };
    }
    return generateEditColumnSql({
      schema: schemaName,
      table: tableName,
      oldColumn: {
        name: column.name,
        dataType: column.dataType,
        isNullable: column.isNullable,
        defaultValue: column.defaultValue || '',
        onUpdateClause: isMySQL && hasMySQLOnUpdate(column.extra, column.dataType) ? 'ON UPDATE CURRENT_TIMESTAMP' : undefined,
      },
      newColumn: {
        name: columnName.trim(),
        dataType: dataType.trim(),
        isNullable,
        defaultValue,
        onUpdateClause,
      },
      customUsingExpression: customUsing.trim() || undefined,
      isMySQL,
    });
  }, [schemaName, tableName, column, columnName, dataType, isNullable, defaultValue, onUpdateClause, customUsing, isMySQL]);

  if (!isOpen || !column) return null;

  const hasChanges = statements.length > 0;
  const isTypeChanging = !isSameDataType(column.dataType, dataType, isMySQL);
  const isMakingNotNull = column.isNullable && !isNullable;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasChanges || !fullSql) return;
    setIsExecuting(true);
    setError(null);
    try {
      await onExecute(fullSql);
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
            <Pencil className="w-4 h-4 text-accent" />
            <span className="text-xs font-semibold text-primary">
              Edit Column: <span className="font-mono text-accent">{column.name}</span>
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
              value={columnName}
              onChange={(e) => setColumnName(e.target.value)}
              placeholder="e.g. email"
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
          />

          <div className="flex items-center gap-2 pt-0.5">
            <input
              type="checkbox"
              id="edit-nullable-chk"
              checked={isNullable}
              onChange={(e) => setIsNullable(e.target.checked)}
              className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
            />
            <label htmlFor="edit-nullable-chk" className="text-xs text-primary select-none cursor-pointer">
              Nullable (Allow NULL)
            </label>
          </div>

          {!isMySQL && isTypeChanging && (
            <div className="space-y-1 p-2.5 rounded bg-elevated border border-border-base">
              <label className="text-[10px] font-mono text-muted flex items-center justify-between">
                <span>POSTGRESQL USING EXPRESSION (OPTIONAL)</span>
                <span className="text-[9px] text-accent">Default: USING "{columnName}"::{dataType}</span>
              </label>
              <input
                type="text"
                value={customUsing}
                onChange={(e) => setCustomUsing(e.target.value)}
                placeholder={`"${columnName}"::${dataType}`}
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
              />
            </div>
          )}

          {isMakingNotNull && (
            <div className="flex items-center gap-2 p-2 rounded bg-status-danger-bg border border-status-danger/30 text-status-danger text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Enforcing NOT NULL will fail if existing rows contain NULL values.</span>
            </div>
          )}

          {isTypeChanging && (
            <div className="flex items-center gap-2 p-2 rounded bg-status-warning-bg border border-status-warning/30 text-status-warning text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Changing data type may require table locking and data rewrite.</span>
            </div>
          )}

          <SqlPreview sql={fullSql} isMySQL={isMySQL} />

          {error && (
            <div className="p-2.5 rounded bg-status-danger-bg border border-status-danger/30 text-status-danger text-xs font-mono">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-border-base">
            <span className="text-[11px] text-muted">
              {hasChanges ? `${statements.length} DDL alteration(s)` : 'No modifications detected'}
            </span>
            <div className="flex items-center gap-2">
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
                disabled={isExecuting || !hasChanges}
                isLoading={isExecuting}
              >
                Save Changes
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
