import React, { useState, useRef, useMemo } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Check,
} from 'lucide-react'

interface DateTimeCellEditorProps {
  mode: 'date' | 'time' | 'datetime'
  currentValue: any
  isNullable?: boolean
  onChange?: (newValue: string) => void
  onCommit: (newValue: string) => void
  onCancel: () => void
  className?: string
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const DAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function padZero(num: number, size = 2): string {
  let s = String(num)
  while (s.length < size) s = '0' + s
  return s
}

export const DateTimeCellEditor: React.FC<DateTimeCellEditorProps> = ({
  mode,
  currentValue,
  isNullable = true,
  onChange,
  onCommit,
  onCancel,
  className,
}) => {
  // Parse initial date/time state
  const rawStr = currentValue === null || currentValue === undefined ? '' : String(currentValue).trim().replace(/^'|'$/g, '')

  const parseInitialDate = () => {
    if (!rawStr) {
      const now = new Date()
      return {
        year: now.getFullYear(),
        month: now.getMonth(),
        day: now.getDate(),
        hours: now.getHours(),
        minutes: now.getMinutes(),
        seconds: now.getSeconds(),
        isNull: true,
      }
    }

    // Try parsing ISO or standard SQL string
    const d = new Date(rawStr.replace(' ', 'T'))
    if (!isNaN(d.getTime())) {
      return {
        year: d.getFullYear(),
        month: d.getMonth(),
        day: d.getDate(),
        hours: d.getHours(),
        minutes: d.getMinutes(),
        seconds: d.getSeconds(),
        isNull: false,
      }
    }

    // Fallback: regex for YYYY-MM-DD or HH:mm:ss
    const dateMatch = rawStr.match(/(\d{4})-(\d{2})-(\d{2})/)
    const timeMatch = rawStr.match(/(\d{2}):(\d{2})(?::(\d{2}))?/)
    const now = new Date()

    return {
      year: dateMatch ? parseInt(dateMatch[1], 10) : now.getFullYear(),
      month: dateMatch ? parseInt(dateMatch[2], 10) - 1 : now.getMonth(),
      day: dateMatch ? parseInt(dateMatch[3], 10) : now.getDate(),
      hours: timeMatch ? parseInt(timeMatch[1], 10) : now.getHours(),
      minutes: timeMatch ? parseInt(timeMatch[2], 10) : now.getMinutes(),
      seconds: timeMatch && timeMatch[3] ? parseInt(timeMatch[3], 10) : 0,
      isNull: false,
    }
  }

  const initial = parseInitialDate()
  const [year, setYear] = useState(initial.year)
  const [month, setMonth] = useState(initial.month)
  const [selectedDay, setSelectedDay] = useState<number | null>(initial.day)
  const [hours, setHours] = useState(initial.hours)
  const [minutes, setMinutes] = useState(initial.minutes)
  const [seconds, setSeconds] = useState(initial.seconds)
  const [hourStr, setHourStr] = useState(padZero(initial.hours))
  const [minuteStr, setMinuteStr] = useState(padZero(initial.minutes))
  const [secondStr, setSecondStr] = useState(padZero(initial.seconds))

  const containerRef = useRef<HTMLDivElement>(null)
  const hourInputRef = useRef<HTMLInputElement>(null)
  const minuteInputRef = useRef<HTMLInputElement>(null)
  const secondInputRef = useRef<HTMLInputElement>(null)

  // Construct formatted string based on components
  const buildFormattedString = (
    y: number,
    m: number,
    d: number | null,
    h: number,
    min: number,
    s: number,
  ): string => {
    const timePart = `${padZero(h)}:${padZero(min)}:${padZero(s)}`
    if (mode === 'time') return timePart
    const maxDays = new Date(y, m + 1, 0).getDate()
    const safeDay = d ? Math.min(d, maxDays) : Math.min(initial.day, maxDays)
    const datePart = `${y}-${padZero(m + 1)}-${padZero(safeDay)}`
    if (mode === 'date') return datePart
    return `${datePart} ${timePart}`
  }

  // Year options list for the Year dropdown (spans current +/- 40 years, keeping current selected)
  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear()
    const start = Math.min(1950, year - 15, current - 15)
    const end = Math.max(2050, year + 15, current + 15)
    const list: number[] = []
    for (let y = start; y <= end; y++) {
      list.push(y)
    }
    return list
  }, [year])

  // Quick preset: NOW
  const handleSetNow = () => {
    const now = new Date()
    const formatted = buildFormattedString(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      now.getHours(),
      now.getMinutes(),
      now.getSeconds(),
    )
    onCommit(formatted)
  }

  // Quick preset: CLEAR to NULL
  const handleClear = () => {
    onCommit('')
  }

  // Time segment typing and navigation handlers
  const handleHourChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '')
    if (!raw) {
      setHourStr('')
      setHours(0)
      return
    }
    const digits = raw.length > 2 ? raw.slice(-2) : raw
    const num = parseInt(digits, 10)
    const clamped = Math.min(23, num)

    if (digits.length === 2) {
      setHourStr(padZero(clamped))
      setHours(clamped)
      setTimeout(() => {
        minuteInputRef.current?.focus()
        minuteInputRef.current?.select()
      }, 0)
    } else if (digits.length === 1 && num >= 3) {
      setHourStr(padZero(clamped))
      setHours(clamped)
      setTimeout(() => {
        minuteInputRef.current?.focus()
        minuteInputRef.current?.select()
      }, 0)
    } else {
      setHourStr(digits)
      setHours(clamped)
    }
  }

  const handleHourBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '')
    const num = raw === '' ? 0 : Math.min(23, Math.max(0, parseInt(raw, 10) || 0))
    setHourStr(padZero(num))
    setHours(num)
  }

  const handleHourKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (hours + 1) % 24
      setHours(next)
      setHourStr(padZero(next))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const prev = (hours - 1 + 24) % 24
      setHours(prev)
      setHourStr(padZero(prev))
    } else if (e.key === 'ArrowRight' || e.key === ':') {
      e.preventDefault()
      minuteInputRef.current?.focus()
      minuteInputRef.current?.select()
    }
  }

  const handleMinuteChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '')
    if (!raw) {
      setMinuteStr('')
      setMinutes(0)
      return
    }
    const digits = raw.length > 2 ? raw.slice(-2) : raw
    const num = parseInt(digits, 10)
    const clamped = Math.min(59, num)

    if (digits.length === 2) {
      setMinuteStr(padZero(clamped))
      setMinutes(clamped)
      setTimeout(() => {
        secondInputRef.current?.focus()
        secondInputRef.current?.select()
      }, 0)
    } else if (digits.length === 1 && num >= 6) {
      setMinuteStr(padZero(clamped))
      setMinutes(clamped)
      setTimeout(() => {
        secondInputRef.current?.focus()
        secondInputRef.current?.select()
      }, 0)
    } else {
      setMinuteStr(digits)
      setMinutes(clamped)
    }
  }

  const handleMinuteBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '')
    const num = raw === '' ? 0 : Math.min(59, Math.max(0, parseInt(raw, 10) || 0))
    setMinuteStr(padZero(num))
    setMinutes(num)
  }

  const handleMinuteKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (minutes + 1) % 60
      setMinutes(next)
      setMinuteStr(padZero(next))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const prev = (minutes - 1 + 60) % 60
      setMinutes(prev)
      setMinuteStr(padZero(prev))
    } else if (e.key === 'ArrowRight' || e.key === ':') {
      e.preventDefault()
      secondInputRef.current?.focus()
      secondInputRef.current?.select()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      hourInputRef.current?.focus()
      hourInputRef.current?.select()
    } else if (e.key === 'Backspace' && minuteStr === '') {
      e.preventDefault()
      hourInputRef.current?.focus()
      hourInputRef.current?.select()
    }
  }

  const handleSecondChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '')
    if (!raw) {
      setSecondStr('')
      setSeconds(0)
      return
    }
    const digits = raw.length > 2 ? raw.slice(-2) : raw
    const num = parseInt(digits, 10)
    const clamped = Math.min(59, num)

    if (digits.length === 2 || (digits.length === 1 && num >= 6)) {
      setSecondStr(padZero(clamped))
      setSeconds(clamped)
    } else {
      setSecondStr(digits)
      setSeconds(clamped)
    }
  }

  const handleSecondBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '')
    const num = raw === '' ? 0 : Math.min(59, Math.max(0, parseInt(raw, 10) || 0))
    setSecondStr(padZero(num))
    setSeconds(num)
  }

  const handleSecondKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (seconds + 1) % 60
      setSeconds(next)
      setSecondStr(padZero(next))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const prev = (seconds - 1 + 60) % 60
      setSeconds(prev)
      setSecondStr(padZero(prev))
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      minuteInputRef.current?.focus()
      minuteInputRef.current?.select()
    } else if (e.key === 'Backspace' && secondStr === '') {
      e.preventDefault()
      minuteInputRef.current?.focus()
      minuteInputRef.current?.select()
    }
  }

  const handleTimePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasteData = e.clipboardData.getData('text').trim()
    const match = pasteData.match(/(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/)
    if (match) {
      e.preventDefault()
      const h = Math.min(23, Math.max(0, parseInt(match[1], 10)))
      const m = Math.min(59, Math.max(0, parseInt(match[2], 10)))
      const s = match[3] ? Math.min(59, Math.max(0, parseInt(match[3], 10))) : 0
      setHours(h)
      setMinutes(m)
      setSeconds(s)
      setHourStr(padZero(h))
      setMinuteStr(padZero(m))
      setSecondStr(padZero(s))
    }
  }

  // Calendar math
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDayOfWeek = new Date(year, month, 1).getDay() // 0 = Sunday

  // Navigation handlers
  const handlePrevYear = () => setYear((y) => y - 1)
  const handleNextYear = () => setYear((y) => y + 1)

  const handlePrevMonth = () => {
    setMonth((m) => {
      if (m === 0) {
        setYear((y) => y - 1)
        return 11
      }
      return m - 1
    })
  }

  const handleNextMonth = () => {
    setMonth((m) => {
      if (m === 11) {
        setYear((y) => y + 1)
        return 0
      }
      return m + 1
    })
  }

  const handleSelectMonth = (newMonth: number) => setMonth(newMonth)
  const handleSelectYear = (newYear: number) => setYear(newYear)
  const handleSelectDay = (day: number) => setSelectedDay(day)

  const handleApply = () => {
    const maxDays = new Date(year, month + 1, 0).getDate()
    const dayToUse = selectedDay ? Math.min(selectedDay, maxDays) : Math.min(initial.day, maxDays)
    const currentVal = buildFormattedString(year, month, dayToUse, hours, minutes, seconds)
    onCommit(currentVal)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      handleApply()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onCancel()
    }
  }

  return (
    <div
      ref={containerRef}
      onKeyDown={handleKeyDown}
      onClick={(e) => e.stopPropagation()}
      className={className || "absolute top-[calc(100%+2px)] left-0 w-[284px] bg-[#1E1D1A] border border-border-hover rounded shadow-2xl shadow-black/80 p-3 z-50 animate-in fade-in zoom-in-95 duration-100 font-mono text-xs select-none"}
    >

      {/* Presets Toolbar: Symmetric 2-column Grid */}
      <div className="grid grid-cols-2 gap-1.5 mb-2.5 pb-2.5 border-b border-border-base">
        <button
          type="button"
          onClick={handleSetNow}
          className="w-full py-1 rounded bg-[#282723] hover:bg-[#383734] text-primary text-[11px] font-medium transition text-center cursor-pointer"
        >
          Now
        </button>
        <button
          type="button"
          onClick={handleClear}
          disabled={!isNullable}
          title={!isNullable ? 'Column is not nullable' : 'Clear to NULL'}
          className={`w-full py-1 rounded text-[11px] font-medium transition text-center ${
            !isNullable
              ? 'bg-[#282723]/40 text-faint cursor-not-allowed'
              : 'bg-[#282723] hover:bg-[#383734] text-muted hover:text-primary cursor-pointer'
          }`}
        >
          Clear
        </button>
      </div>

      {/* Calendar Grid (for Date and DateTime) */}
      {mode !== 'time' && (
        <div className="mb-2.5">
          {/* Month & Year Navigation Header with Direct Year Selection */}
          <div className="flex items-center justify-between mb-2 px-0.5">
            {/* Left navigation: Jump year back, jump month back */}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handlePrevYear}
                title="Previous Year (<<)"
                className="p-1 text-muted hover:text-primary hover:bg-hover rounded transition cursor-pointer"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handlePrevMonth}
                title="Previous Month (<)"
                className="p-1 text-muted hover:text-primary hover:bg-hover rounded transition cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Center selectors: Month dropdown & Year dropdown */}
            <div className="flex items-center gap-1.5">
              <select
                value={month}
                onChange={(e) => handleSelectMonth(parseInt(e.target.value, 10))}
                className="bg-base hover:bg-hover text-primary border border-border-base hover:border-border-hover rounded px-1.5 py-0.5 text-xs font-medium outline-none cursor-pointer transition text-center"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx} className="bg-[#1E1D1A] text-primary">
                    {name}
                  </option>
                ))}
              </select>

              <select
                value={year}
                onChange={(e) => handleSelectYear(parseInt(e.target.value, 10))}
                className="bg-base hover:bg-hover text-primary border border-border-base hover:border-border-hover rounded px-1.5 py-0.5 text-xs font-mono font-medium outline-none cursor-pointer transition text-center"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y} className="bg-[#1E1D1A] text-primary">
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Right navigation: Jump month forward, jump year forward */}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleNextMonth}
                title="Next Month (>)"
                className="p-1 text-muted hover:text-primary hover:bg-hover rounded transition cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNextYear}
                title="Next Year (>>)"
                className="p-1 text-muted hover:text-primary hover:bg-hover rounded transition cursor-pointer"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Days of week */}
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted mb-1 font-sans">
            {DAY_NAMES.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>

          {/* Day Numbers Grid */}
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {/* Empty slots for offset */}
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
              <span key={`empty-${idx}`} className="p-1" />
            ))}

            {/* Month days */}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1
              const isSelected = selectedDay === day
              return (
                <button
                  key={`day-${day}`}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  onDoubleClick={() => {
                    setSelectedDay(day)
                    const formatted = buildFormattedString(year, month, day, hours, minutes, seconds)
                    onCommit(formatted)
                  }}
                  className={`p-1 rounded transition text-center cursor-pointer ${
                    isSelected
                      ? 'bg-accent-subtle text-accent border border-accent/40 font-semibold'
                      : 'text-[#C7C5BD] hover:bg-hover hover:text-primary border border-transparent'
                  }`}
                >
                  {day}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Time Controls (for Time and DateTime) */}
      {mode !== 'date' && (
        mode === 'time' ? (
          <div className="py-4 flex flex-col items-center justify-center">
            <div className="flex items-center gap-1.5 font-mono text-sm">
              <input
                ref={hourInputRef}
                type="text"
                inputMode="numeric"
                value={hourStr}
                onChange={handleHourChange}
                onBlur={handleHourBlur}
                onKeyDown={handleHourKeyDown}
                onPaste={handleTimePaste}
                onFocus={(e) => e.target.select()}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="w-14 py-2 text-center bg-base border border-border-base focus:border-accent rounded text-primary outline-none font-mono text-sm font-semibold transition select-all"
              />
              <span className="text-muted font-bold text-base px-1 select-none">:</span>
              <input
                ref={minuteInputRef}
                type="text"
                inputMode="numeric"
                value={minuteStr}
                onChange={handleMinuteChange}
                onBlur={handleMinuteBlur}
                onKeyDown={handleMinuteKeyDown}
                onPaste={handleTimePaste}
                onFocus={(e) => e.target.select()}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="w-14 py-2 text-center bg-base border border-border-base focus:border-accent rounded text-primary outline-none font-mono text-sm font-semibold transition select-all"
              />
              <span className="text-muted font-bold text-base px-1 select-none">:</span>
              <input
                ref={secondInputRef}
                type="text"
                inputMode="numeric"
                value={secondStr}
                onChange={handleSecondChange}
                onBlur={handleSecondBlur}
                onKeyDown={handleSecondKeyDown}
                onPaste={handleTimePaste}
                onFocus={(e) => e.target.select()}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="w-14 py-2 text-center bg-base border border-border-base focus:border-accent rounded text-primary outline-none font-mono text-sm font-semibold transition select-all"
              />
            </div>
            <div className="flex items-center justify-center gap-10 mt-1.5 text-[10px] text-muted font-mono">
              <span>HH</span>
              <span>MM</span>
              <span>SS</span>
            </div>
          </div>
        ) : (
          <div className="pt-2.5 border-t border-border-base mb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs text-muted font-medium">
                <Clock className="w-3.5 h-3.5" />
                <span>Time</span>
              </div>
              <div className="flex items-center gap-1 font-mono text-xs">
                <input
                  ref={hourInputRef}
                  type="text"
                  inputMode="numeric"
                  value={hourStr}
                  onChange={handleHourChange}
                  onBlur={handleHourBlur}
                  onKeyDown={handleHourKeyDown}
                  onPaste={handleTimePaste}
                  onFocus={(e) => e.target.select()}
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  className="w-10 py-1 text-center bg-base border border-border-base focus:border-accent rounded text-primary outline-none font-mono text-xs transition select-all"
                />
                <span className="text-muted font-bold select-none px-0.5">:</span>
                <input
                  ref={minuteInputRef}
                  type="text"
                  inputMode="numeric"
                  value={minuteStr}
                  onChange={handleMinuteChange}
                  onBlur={handleMinuteBlur}
                  onKeyDown={handleMinuteKeyDown}
                  onPaste={handleTimePaste}
                  onFocus={(e) => e.target.select()}
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  className="w-10 py-1 text-center bg-base border border-border-base focus:border-accent rounded text-primary outline-none font-mono text-xs transition select-all"
                />
                <span className="text-muted font-bold select-none px-0.5">:</span>
                <input
                  ref={secondInputRef}
                  type="text"
                  inputMode="numeric"
                  value={secondStr}
                  onChange={handleSecondChange}
                  onBlur={handleSecondBlur}
                  onKeyDown={handleSecondKeyDown}
                  onPaste={handleTimePaste}
                  onFocus={(e) => e.target.select()}
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  className="w-10 py-1 text-center bg-base border border-border-base focus:border-accent rounded text-primary outline-none font-mono text-xs transition select-all"
                />
              </div>
            </div>
          </div>
        )
      )}

      {/* Footer Action Buttons: Symmetrical 2-column layout */}
      <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-border-base">
        <button
          type="button"
          onClick={onCancel}
          className="w-full py-1.5 rounded text-xs text-muted hover:text-primary hover:bg-hover border border-transparent hover:border-border-hover transition text-center cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleApply}
          className="w-full py-1.5 rounded bg-[#282723] hover:bg-[#383734] border border-border-base hover:border-border-hover text-primary text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm shadow-black/40"
        >
          <Check className="w-3.5 h-3.5 text-accent" /> Apply
        </button>
      </div>
    </div>
  )
}
