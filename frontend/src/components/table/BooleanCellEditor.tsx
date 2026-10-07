import React, { useState, useEffect, useRef } from 'react'
import { Check, X } from 'lucide-react'

interface BooleanCellEditorProps {
  currentValue: any
  isNullable?: boolean
  onCommit: (newValue: string) => void
  onCancel: () => void
}

export const BooleanCellEditor: React.FC<BooleanCellEditorProps> = ({
  currentValue,
  isNullable = true,
  onCommit,
  onCancel,
}) => {
  const options: { label: string; value: string; color: string; icon?: React.ReactNode }[] = [
    {
      label: 'true',
      value: 'true',
      color: '#7E9F85',
      icon: <Check className="w-3 h-3 text-status-success" />,
    },
    {
      label: 'false',
      value: 'false',
      color: '#C97A72',
      icon: <X className="w-3 h-3 text-status-danger" />,
    },
  ]

  if (isNullable) {
    options.push({
      label: 'NULL',
      value: '',
      color: '#78756D',
    })
  }

  // Determine initial selected index
  const normalizedInitial =
    currentValue === null || currentValue === undefined || String(currentValue).trim() === ''
      ? ''
      : String(currentValue).toLowerCase() === 'true' || currentValue === true || String(currentValue) === '1'
        ? 'true'
        : 'false'

  const initialIndex = options.findIndex((o) => o.value === normalizedInitial)
  const [selectedIndex, setSelectedIndex] = useState<number>(initialIndex >= 0 ? initialIndex : 0)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    containerRef.current?.focus()
  }, [])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      setSelectedIndex((prev) => (prev + 1) % options.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      setSelectedIndex((prev) => (prev - 1 + options.length) % options.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      onCommit(options[selectedIndex].value)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onCancel()
    }
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onClick={(e) => e.stopPropagation()}
      className="outline-none"
    >
      {/* Anchored Popover Menu */}
      <div className="absolute top-[calc(100%+2px)] left-0 min-w-[130px] bg-[#1E1D1A] border border-border-hover rounded shadow-2xl shadow-black/80 py-1 z-50 animate-in fade-in zoom-in-95 duration-100 font-mono text-xs">
        <div className="px-2 py-1 text-[10px] uppercase font-sans text-muted font-medium tracking-wider border-b border-border-base mb-1">
          Boolean Value
        </div>
        {options.map((opt, idx) => {
          const isHighlighted = idx === selectedIndex
          const isCurrent = opt.value === normalizedInitial

          return (
            <button
              key={opt.label}
              type="button"
              onClick={() => onCommit(opt.value)}
              onMouseEnter={() => setSelectedIndex(idx)}
              className={`w-full px-2.5 py-1.5 flex items-center justify-between text-left cursor-pointer transition-colors ${
                isHighlighted
                  ? 'bg-[#282723] text-primary'
                  : 'text-[#C7C5BD] hover:bg-hover'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: opt.color }}
                />
                <span className={opt.label === 'NULL' ? 'italic text-muted' : 'font-medium'}>
                  {opt.label}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {isCurrent && <span className="text-[10px] text-muted font-sans">current</span>}
                {opt.icon}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
