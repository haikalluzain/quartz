import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Clock, Calendar, ChevronDown } from 'lucide-react';
import { BaseType } from '../../utils/columnTypeConfig';
import {
  DefaultValueMode,
  getDefaultOptionsForType,
  parseDefaultValue,
  buildDefaultValueString,
  getDefaultTimestampNow,
  getDefaultDateToday,
  getDefaultTimeNow,
} from '../../utils/columnDefaultConfig';
import { DateTimeCellEditor } from '../table/DateTimeCellEditor';

export interface DefaultValueConfiguratorProps {
  baseType: BaseType;
  value: string;
  onChange: (newValue: string) => void;
  isMySQL: boolean;
  disabled?: boolean;
}

export const DefaultValueConfigurator: React.FC<DefaultValueConfiguratorProps> = ({
  baseType,
  value,
  onChange,
  isMySQL,
  disabled = false,
}) => {
  const options = useMemo(
    () => getDefaultOptionsForType(baseType, isMySQL),
    [baseType, isMySQL],
  );

  const parsed = useMemo(() => {
    return parseDefaultValue(value, baseType, isMySQL);
  }, [value, baseType, isMySQL]);

  const [activeMode, setActiveMode] = useState<DefaultValueMode>(parsed.mode);
  const [inputValue, setInputValue] = useState<string>(parsed.customValue);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerContainerRef = useRef<HTMLDivElement>(null);
  const prevPickerOpenRef = useRef(false);

  // Auto-scroll modal so full date picker and its Apply button are comfortably visible with bottom padding
  useEffect(() => {
    if (isPickerOpen) {
      const frame = requestAnimationFrame(() => {
        pickerContainerRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest',
        });
      });
      return () => cancelAnimationFrame(frame);
    } else if (prevPickerOpenRef.current && !isPickerOpen) {
      const frame = requestAnimationFrame(() => {
        pickerRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest',
        });
      });
      return () => cancelAnimationFrame(frame);
    }
    prevPickerOpenRef.current = isPickerOpen;
  }, [isPickerOpen]);

  // Sync mode and customValue when incoming value or baseType changes from outside
  useEffect(() => {
    const p = parseDefaultValue(value, baseType, isMySQL);
    setActiveMode(p.mode);
    setInputValue(p.customValue);
  }, [value, baseType, isMySQL]);

  // Handle clicking outside date/time picker
  useEffect(() => {
    if (!isPickerOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isPickerOpen]);

  // Defensive baseType switch handling
  const prevBaseTypeRef = useRef(baseType);
  useEffect(() => {
    if (prevBaseTypeRef.current !== baseType) {
      const prevType = prevBaseTypeRef.current;
      prevBaseTypeRef.current = baseType;
      const isBothDate =
        ['timestamp', 'datetime', 'date', 'time'].includes(prevType) &&
        ['timestamp', 'datetime', 'date', 'time'].includes(baseType);
      const isBothText =
        ['varchar', 'char', 'text', 'longtext'].includes(prevType) &&
        ['varchar', 'char', 'text', 'longtext'].includes(baseType);
      const isBothNum =
        ['integer', 'bigint', 'smallint', 'decimal', 'float'].includes(prevType) &&
        ['integer', 'bigint', 'smallint', 'decimal', 'float'].includes(baseType);

      const p = parseDefaultValue(value, baseType, isMySQL);
      if (
        !isBothDate &&
        !isBothText &&
        !isBothNum &&
        p.mode === 'custom_expression' &&
        value.trim() !== ''
      ) {
        onChange('');
      }
    }
  }, [baseType, value, isMySQL, onChange]);

  const handleModeChange = (newMode: DefaultValueMode) => {
    setActiveMode(newMode);
    let initialVal = inputValue;

    if (newMode === 'specific_datetime') {
      if (!initialVal) {
        initialVal = getDefaultTimestampNow();
        setInputValue(initialVal);
      }
      setIsPickerOpen(true);
    } else if (newMode === 'specific_date') {
      if (!initialVal) {
        initialVal = getDefaultDateToday();
        setInputValue(initialVal);
      }
      setIsPickerOpen(true);
    } else if (newMode === 'specific_time') {
      if (!initialVal) {
        initialVal = getDefaultTimeNow();
        setInputValue(initialVal);
      }
      setIsPickerOpen(true);
    } else {
      setIsPickerOpen(false);
      if (newMode === 'specific_number' && !initialVal) {
        initialVal = '1';
        setInputValue(initialVal);
      } else if (newMode === 'specific_json' && !initialVal) {
        initialVal = '{\n  \n}';
        setInputValue(initialVal);
      }
    }

    const nextStr = buildDefaultValueString(
      newMode,
      initialVal,
      baseType,
      isMySQL,
    );
    onChange(nextStr);
  };

  const handleInputChange = (newInput: string) => {
    setInputValue(newInput);
    const nextStr = buildDefaultValueString(
      activeMode,
      newInput,
      baseType,
      isMySQL,
    );
    onChange(nextStr);
  };

  const isInputNeeded = [
    'specific_datetime',
    'specific_date',
    'specific_time',
    'specific_number',
    'specific_uuid',
    'string_literal',
    'specific_json',
    'custom_expression',
  ].includes(activeMode);

  return (
    <div className={`space-y-1.5 ${disabled ? 'opacity-40' : ''}`}>
      <div className="flex items-center justify-between">
        <label className="text-[11px] font-mono text-secondary">
          Default Value
        </label>
        {value.trim() !== '' ? (
          <span
            className="text-[10px] font-mono text-accent truncate max-w-[220px]"
            title={value}
          >
            SQL: {value}
          </span>
        ) : (
          <span className="text-[10px] font-mono text-muted">
            NULL (No default)
          </span>
        )}
      </div>

      {disabled ? (
        <div className="px-2.5 py-1.5 rounded bg-base border border-border-base text-[11px] font-mono text-muted italic">
          Auto-increment sequence manages default value
        </div>
      ) : (
        <div className="space-y-1.5">
          <select
            disabled={disabled}
            value={activeMode}
            onChange={(e) =>
              handleModeChange(e.target.value as DefaultValueMode)
            }
            className="w-full h-8 bg-base border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono cursor-pointer"
          >
            {options.map((opt) => (
              <option key={opt.mode} value={opt.mode}>
                {opt.label}
              </option>
            ))}
          </select>

          {isInputNeeded && (
            <div className="pt-0.5">
              {(activeMode === 'specific_datetime' ||
                activeMode === 'specific_date' ||
                activeMode === 'specific_time') && (
                <div ref={pickerRef} className="relative space-y-1">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setIsPickerOpen((prev) => !prev)}
                    className="w-full h-8 flex items-center justify-between bg-elevated border border-border-base hover:border-[#383734] focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono transition text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 truncate">
                      {activeMode === 'specific_time' ? (
                        <Clock className="w-3.5 h-3.5 text-accent shrink-0" />
                      ) : (
                        <Calendar className="w-3.5 h-3.5 text-accent shrink-0" />
                      )}
                      <span className={inputValue ? 'text-primary' : 'text-muted'}>
                        {inputValue ||
                          (activeMode === 'specific_time'
                            ? 'Select time...'
                            : activeMode === 'specific_date'
                            ? 'Select date...'
                            : 'Select date & time...')}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform duration-150 ${
                        isPickerOpen ? 'rotate-180 text-accent' : ''
                      }`}
                    />
                  </button>

                  <span className="text-[10px] text-muted font-mono block">
                    {activeMode === 'specific_time'
                      ? "Formatted as SQL time literal 'HH:MM:SS'"
                      : activeMode === 'specific_date'
                      ? "Formatted as SQL date literal 'YYYY-MM-DD'"
                      : "Formatted as SQL timestamp literal 'YYYY-MM-DD HH:MM:SS'"}
                  </span>

                  {isPickerOpen && (
                    <div
                      ref={pickerContainerRef}
                      className="absolute top-[calc(100%+4px)] left-0 z-50"
                    >
                      <DateTimeCellEditor
                        mode={
                          activeMode === 'specific_time'
                            ? 'time'
                            : activeMode === 'specific_date'
                            ? 'date'
                            : 'datetime'
                        }
                        currentValue={inputValue}
                        isNullable={true}
                        onCommit={(newVal) => {
                          if (!newVal) {
                            handleModeChange('none');
                          } else {
                            handleInputChange(newVal);
                          }
                          setIsPickerOpen(false);
                        }}
                        onCancel={() => setIsPickerOpen(false)}
                        className="w-[284px] bg-[#1E1D1A] border border-[#383734] rounded shadow-2xl shadow-black/80 p-3 font-mono text-xs select-none"
                      />
                      {/* Dynamic bottom breathing room under the dropdown when open */}
                      <div
                        className="h-8 pointer-events-none"
                        aria-hidden="true"
                      />
                    </div>
                  )}
                </div>
              )}

              {activeMode === 'specific_number' && (
                <input
                  type="number"
                  step={['decimal', 'float'].includes(baseType) ? 'any' : '1'}
                  disabled={disabled}
                  value={inputValue}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder="e.g. 100"
                  className="w-full h-8 bg-elevated border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
                />
              )}

              {activeMode === 'specific_uuid' && (
                <input
                  type="text"
                  disabled={disabled}
                  value={inputValue}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder="e.g. a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"
                  className="w-full h-8 bg-elevated border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
                />
              )}

              {activeMode === 'string_literal' && (
                <div className="space-y-1">
                  <input
                    type="text"
                    disabled={disabled}
                    value={inputValue}
                    onChange={(e) => handleInputChange(e.target.value)}
                    placeholder="e.g. active"
                    className="w-full h-8 bg-elevated border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
                  />
                  <span className="text-[10px] text-muted font-mono block">
                    Text is safely quoted as a string literal ('{inputValue || '...'}') in SQL
                  </span>
                </div>
              )}

              {activeMode === 'specific_json' && (
                <textarea
                  rows={2}
                  disabled={disabled}
                  value={inputValue}
                  onChange={(e) => handleInputChange(e.target.value)}
                  placeholder='{"key": "value"}'
                  className="w-full bg-elevated border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 py-1.5 outline-none font-mono resize-none"
                />
              )}

              {activeMode === 'custom_expression' && (
                <div className="space-y-1">
                  <input
                    type="text"
                    disabled={disabled}
                    value={inputValue}
                    onChange={(e) => handleInputChange(e.target.value)}
                    placeholder="Raw SQL expression, e.g. NOW() + INTERVAL '1 day'"
                    className="w-full h-8 bg-elevated border border-border-base focus:border-accent text-primary text-xs rounded px-2.5 outline-none font-mono"
                  />
                  <span className="text-[10px] text-status-warning font-mono block">
                    Raw expression will be executed as-is by the database engine
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
