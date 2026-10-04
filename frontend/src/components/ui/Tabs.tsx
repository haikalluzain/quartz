import React from "react"
import { X } from "lucide-react"

export interface TabItemProps {
  id: string
  label: React.ReactNode
  icon?: React.ReactNode
  isDirty?: boolean
  isCloseable?: boolean
  title?: string
}

export interface TabsProps {
  items: TabItemProps[]
  activeId: string
  onSelect: (id: string) => void
  onClose?: (id: string, e: React.MouseEvent) => void
  variant?: "bar" | "pill"
  className?: string
  rightContent?: React.ReactNode
}

export const Tabs: React.FC<TabsProps> = ({
  items,
  activeId,
  onSelect,
  onClose,
  variant = "bar",
  className = "",
  rightContent,
}) => {
  return (
    <div
      className={`flex items-center justify-between border-b border-border-base bg-surface shrink-0 select-none overflow-x-auto ${className}`}
    >
      <div
        className={`flex items-center min-w-0 ${
          variant === "pill" ? "gap-1.5 px-3" : ""
        }`}
      >
        {items.map((tab) => {
          const isActive = tab.id === activeId

          if (variant === "pill") {
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelect(tab.id)}
                title={tab.title}
                className={`group flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors cursor-pointer shrink-0 font-ui ${
                  isActive
                    ? "bg-accent-subtle text-accent border border-accent/25 font-medium"
                    : "text-muted hover:text-primary hover:bg-hover border border-transparent font-normal"
                }`}
              >
                {tab.icon && <span className="shrink-0">{tab.icon}</span>}
                <span className="truncate">{tab.label}</span>
                {tab.isDirty && (
                  <span className="w-1.5 h-1.5 rounded-full bg-status-warning shrink-0" />
                )}
                {tab.isCloseable && onClose && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation()
                      onClose(tab.id, e)
                    }}
                    className="p-0.5 ml-1 text-muted hover:text-primary hover:bg-hover rounded opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </span>
                )}
              </button>
            )
          }

          // Default "bar" variant (active surface differentiation, no accent line)
          return (
            <div
              key={tab.id}
              onClick={() => onSelect(tab.id)}
              title={tab.title}
              className={`group flex items-center gap-2 px-3 h-8 text-xs border-r border-border-base cursor-pointer shrink-0 transition-colors relative font-ui ${
                isActive
                  ? "bg-base text-primary font-medium border-x border-t border-border-base shadow-xs"
                  : "bg-surface text-muted hover:text-secondary hover:bg-hover"
              }`}
            >
              {tab.icon && <span className="shrink-0">{tab.icon}</span>}
              <span className="truncate">{tab.label}</span>
              {tab.isDirty && (
                <span className="w-1.5 h-1.5 rounded-full bg-status-warning shrink-0" />
              )}
              {tab.isCloseable && onClose && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onClose(tab.id, e)
                  }}
                  className="p-0.5 text-muted hover:text-primary hover:bg-hover rounded opacity-60 group-hover:opacity-100 transition-opacity ml-1 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )
        })}
      </div>
      {rightContent && <div className="flex items-center shrink-0 pr-2">{rightContent}</div>}
    </div>
  )
}
