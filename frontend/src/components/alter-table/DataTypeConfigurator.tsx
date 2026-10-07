import React, { useMemo } from 'react';
import {
  BaseType,
  TypeConfig,
  getTypeGroupOptions,
} from '../../utils/columnTypeConfig';

export interface DataTypeConfiguratorProps {
  config: TypeConfig;
  onChange: (newConfig: TypeConfig) => void;
  isMySQL: boolean;
}

export const DataTypeConfigurator: React.FC<DataTypeConfiguratorProps> = ({
  config,
  onChange,
  isMySQL,
}) => {
  const groups = useMemo(() => getTypeGroupOptions(isMySQL), [isMySQL]);

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <label className="text-[11px] font-mono text-secondary">Data Type *</label>
        <select
          value={config.baseType}
          onChange={(e) => {
            const nextBase = e.target.value as BaseType;
            onChange({
              ...config,
              baseType: nextBase,
              length:
                nextBase === 'varchar'
                  ? config.length || 255
                  : nextBase === 'char'
                  ? config.length || 1
                  : undefined,
              precision:
                nextBase === 'decimal'
                  ? config.precision || (isMySQL ? 10 : 12)
                  : config.precision,
              scale: nextBase === 'decimal' ? config.scale || 2 : undefined,
              withTimezone:
                nextBase === 'timestamp'
                  ? config.withTimezone ?? true
                  : config.withTimezone,
            });
          }}
          className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
        >
          {groups.map((grp) => (
            <optgroup
              key={grp.group}
              label={grp.group}
              className="bg-surface text-muted font-sans"
            >
              {grp.options.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-base text-primary font-mono"
                >
                  {opt.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* Contextual Type Specific Configuration */}
      {(config.baseType === 'varchar' || config.baseType === 'char') && (
        <div className="p-2.5 rounded bg-elevated/60 border border-border-base space-y-1 animate-in fade-in duration-100">
          <div className="flex items-center justify-between text-[10px] font-mono text-muted">
            <span>{config.baseType.toUpperCase()} MAXIMUM LENGTH</span>
            <span>
              {config.baseType === 'varchar'
                ? isMySQL
                  ? 'Default: 255'
                  : 'Optional (unlimited if empty)'
                : 'Default: 1'}
            </span>
          </div>
          <input
            type="number"
            min={1}
            max={65535}
            value={config.length ?? ''}
            onChange={(e) =>
              onChange({
                ...config,
                length: e.target.value ? parseInt(e.target.value, 10) : undefined,
              })
            }
            placeholder={
              config.baseType === 'varchar'
                ? isMySQL
                  ? '255'
                  : 'Unlimited (leave blank for no limit)'
                : '1'
            }
            className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
          />
        </div>
      )}

      {(config.baseType === 'timestamp' || config.baseType === 'datetime') && (
        <div className="p-2.5 rounded bg-elevated/60 border border-border-base space-y-2 animate-in fade-in duration-100">
          <div className="text-[10px] font-mono text-muted flex items-center justify-between">
            <span>TIMESTAMP & TIMEZONE CONFIGURATION</span>
            <span className="text-accent">{isMySQL ? 'MySQL' : 'PostgreSQL'}</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-mono text-secondary">
                Fractional Seconds Precision
              </label>
              <select
                value={config.precision ?? ''}
                onChange={(e) =>
                  onChange({
                    ...config,
                    precision:
                      e.target.value !== ''
                        ? parseInt(e.target.value, 10)
                        : undefined,
                  })
                }
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
              >
                <option value="">
                  {isMySQL
                    ? '0 (Seconds: YYYY-MM-DD HH:MM:SS)'
                    : 'Default (Microsecond / 6)'}
                </option>
                <option value="0">0 — No fractional seconds</option>
                <option value="3">3 — Milliseconds (.123)</option>
                <option value="6">6 — Microseconds (.123456)</option>
              </select>
            </div>

            <div className="flex items-center gap-2 pt-4">
              {!isMySQL && config.baseType === 'timestamp' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="type-with-tz"
                    checked={config.withTimezone ?? true}
                    onChange={(e) =>
                      onChange({ ...config, withTimezone: e.target.checked })
                    }
                    className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
                  />
                  <label
                    htmlFor="type-with-tz"
                    className="text-xs text-primary select-none cursor-pointer"
                  >
                    With Time Zone (TIMESTAMPTZ)
                  </label>
                </div>
              ) : isMySQL ? (
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="type-on-update"
                    checked={Boolean(config.onUpdateCurrentTimestamp)}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        onUpdateCurrentTimestamp: e.target.checked,
                      })
                    }
                    className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
                  />
                  <label
                    htmlFor="type-on-update"
                    className="text-xs text-primary select-none cursor-pointer"
                  >
                    Auto-update on change
                  </label>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {config.baseType === 'time' && (
        <div className="p-2.5 rounded bg-elevated/60 border border-border-base space-y-2 animate-in fade-in duration-100">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-mono text-secondary">
                Time Precision
              </label>
              <select
                value={config.precision ?? ''}
                onChange={(e) =>
                  onChange({
                    ...config,
                    precision:
                      e.target.value !== ''
                        ? parseInt(e.target.value, 10)
                        : undefined,
                  })
                }
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
              >
                <option value="">Default (Seconds)</option>
                <option value="3">3 — Milliseconds</option>
                <option value="6">6 — Microseconds</option>
              </select>
            </div>
            {!isMySQL && (
              <div className="flex items-center gap-2 pt-4">
                <input
                  type="checkbox"
                  id="time-tz"
                  checked={Boolean(config.withTimezone)}
                  onChange={(e) =>
                    onChange({ ...config, withTimezone: e.target.checked })
                  }
                  className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
                />
                <label
                  htmlFor="time-tz"
                  className="text-xs text-primary select-none cursor-pointer"
                >
                  With Time Zone
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {config.baseType === 'decimal' && (
        <div className="p-2.5 rounded bg-elevated/60 border border-border-base space-y-1 animate-in fade-in duration-100">
          <div className="text-[10px] font-mono text-muted">
            DECIMAL / NUMERIC PRECISION & SCALE
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-mono text-secondary">
                Precision (Total digits)
              </label>
              <input
                type="number"
                min={1}
                max={65}
                value={config.precision ?? (isMySQL ? 10 : 12)}
                onChange={(e) =>
                  onChange({
                    ...config,
                    precision: e.target.value ? parseInt(e.target.value, 10) : '',
                  })
                }
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-mono text-secondary">
                Scale (Decimal places)
              </label>
              <input
                type="number"
                min={0}
                max={30}
                value={config.scale ?? 2}
                onChange={(e) =>
                  onChange({
                    ...config,
                    scale: e.target.value ? parseInt(e.target.value, 10) : '',
                  })
                }
                className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
              />
            </div>
          </div>
        </div>
      )}

      {isMySQL &&
        (config.baseType === 'integer' ||
          config.baseType === 'bigint' ||
          config.baseType === 'smallint') && (
          <div className="p-2.5 rounded bg-elevated/60 border border-border-base flex items-center gap-2 animate-in fade-in duration-100">
            <input
              type="checkbox"
              id="type-unsigned"
              checked={Boolean(config.isUnsigned)}
              onChange={(e) =>
                onChange({ ...config, isUnsigned: e.target.checked })
              }
              className="accent-[#4FA39C] w-4 h-4 rounded cursor-pointer"
            />
            <label
              htmlFor="type-unsigned"
              className="text-xs text-primary select-none cursor-pointer"
            >
              UNSIGNED (Non-negative values only: 0 to 2× signed range)
            </label>
          </div>
        )}

      {config.baseType === 'custom' && (
        <div className="p-2.5 rounded bg-elevated/60 border border-border-base space-y-1 animate-in fade-in duration-100">
          <label className="text-[10px] font-mono text-muted">
            CUSTOM / DOMAIN TYPE NAME
          </label>
          <input
            type="text"
            required
            value={config.customType || ''}
            onChange={(e) =>
              onChange({ ...config, customType: e.target.value })
            }
            placeholder="e.g. citext, geometry(Point, 4326), custom_enum"
            className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
          />
        </div>
      )}
    </div>
  );
};
