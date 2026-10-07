import React, { useState, useEffect, useRef, useMemo } from 'react'
import { Check, Search } from 'lucide-react'

interface EnumCellEditorProps {
  options: string[]
  currentValue: any
  isNullable?: boolean
  onCommit: (newValue: string) => void
  onCancel: () => void
}

export const EnumCellEditor: React.FC<EnumCellEditorProps> = ({
  options,
  currentValue,
  isNullable = true,
  onCommit,
  onCancel,
}) => {
  const [search, setSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const listContainerRef = useRef<HTMLDivElement>(null)

  const currentStr = currentValue === null || currentValue === undefined ? '' : String(currentValue)

  // Construct items list: allowed values + NULL option if nullable
  const allItems = useMemo(() => {
    const list: { label: string; value: string; isNull?: boolean }[] = options.map((opt) => ({
      label: opt,
      value: opt,
    }))
    if (isNullable) {
      list.push({
        label: 'NULL',
        value: '',
        isNull: true,
      })
    }
    return list
  }, [options, isNullable])

  // Filter based on search
  const filteredItems = useMemo(() => {
    if (!search.trim()) return allItems
    const query = search.toLowerCase()
    return allItems.filter(
      (item) => item.label.toLowerCase().includes(query) || (item.isNull && 'null'.includes(query)),
    )
  }, [allItems, search])

  // Highlighted index
  const initialIndex = filteredItems.findIndex((item) => item.value === currentStr)
  const [selectedIndex, setSelectedIndex] = useState<number>(initialIndex >= 0 ? initialIndex : 0)

  // Auto-focus search input if options > 5, otherwise focus container
  useEffect(() => {
    if (options.length > 5) {
      searchInputRef.current?.focus()
    } else {
      listContainerRef.current?.focus()
    }
  }, [options.length])

  // Reset selected index when search changes
  useEffect(() => {
    setSelectedIndex(0)
  }, [search])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredItems.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (filteredItems[selectedIndex]) {
        onCommit(filteredItems[selectedIndex].value)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onCancel()
    }
  }

  return (
    <div
      ref={listContainerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onClick={(e) => e.stopPropagation()}
      className="outline-none"
    >
      <div className="absolute top-[calc(100%+2px)] left-0 min-w-[180px] max-w-[280px] bg-[#1E1D1A] border border-border-hover rounded shadow-2xl shadow-black/80 py-1 z-50 animate-in fade-in zoom-in-95 duration-100 font-mono text-xs">
        {/* Search input if > 5 options */}
        {options.length > 5 && (
          <div className="px-2 py-1 border-b border-border-base mb-1">
            <div className="flex items-center gap-1.5 px-2 py-1 bg-base border border-border-base rounded focus-within:border-[#4FA39C]">
              <Search className="w-3 h-3 text-muted shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter values..."
                className="w-full bg-transparent text-primary outline-none text-xs placeholder-[#78756D]"
                onKeyDown={handleKeyDown}
              />
            </div>
          </div>
        )}

        <div className="px-2 py-1 text-[10px] uppercase font-sans text-muted font-medium tracking-wider flex items-center justify-between">
          <span>Allowed Values</span>
          <span className="text-[9px] text-faint">({filteredItems.length})</span>
        </div>

        {/* Options list */}
        <div className="max-h-56 overflow-y-auto divide-y divide-[#201F1C]/40">
          {filteredItems.length === 0 ? (
            <div className="px-3 py-2 text-muted italic text-center text-xs">
              No matching values
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isHighlighted = idx === selectedIndex
              const isCurrent = item.value === currentStr

              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onCommit(item.value)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full px-2.5 py-1.5 flex items-center justify-between text-left cursor-pointer transition-colors ${
                    isHighlighted
                      ? 'bg-[#282723] text-primary'
                      : 'text-[#C7C5BD] hover:bg-hover'
                  }`}
                >
                  <span
                    className={`truncate ${
                      item.isNull ? 'italic text-muted' : isCurrent ? 'text-accent font-medium' : ''
                    }`}
                  >
                    {item.label}
                  </span>
                  {isCurrent && <Check className="w-3.5 h-3.5 text-accent shrink-0 ml-2" />}
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
