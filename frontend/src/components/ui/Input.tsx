import React from "react"
import { X } from "lucide-react"

export type InputSize = "sm" | "md"
export type InputVariant = "sans" | "mono"

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  inputSize?: InputSize
  variant?: InputVariant
  leftIcon?: React.ReactNode
  rightIcon?: React.ReactNode
  isClearable?: boolean
  onClear?: () => void
  error?: boolean
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      inputSize = "sm",
      variant = "sans",
      leftIcon,
      rightIcon,
      isClearable = false,
      onClear,
      error = false,
      disabled,
      className = "",
      value,
      ...props
    },
    ref,
  ) => {
    const sizeClasses =
      inputSize === "sm" ? "h-7 text-xs px-2.5" : "h-8 text-xs px-2.5"
    const fontClass = variant === "mono" ? "font-mono" : "font-ui"
    const errorClasses = error
      ? "border-status-danger focus:border-status-danger"
      : "border-border-base focus:border-border-accent"

    const hasClearButton = isClearable && !disabled && Boolean(value) && Boolean(onClear)

    return (
      <div className={`relative flex items-center w-full ${disabled ? "opacity-50 pointer-events-none" : ""}`}>
        {leftIcon && (
          <div className="absolute left-2 flex items-center pointer-events-none text-muted shrink-0">
            {leftIcon}
          </div>
        )}
        <input
          ref={ref}
          disabled={disabled}
          value={value}
          className={`w-full bg-base border text-primary placeholder:text-muted rounded transition-colors outline-none ring-0 ${
            leftIcon ? "pl-7" : ""
          } ${rightIcon || hasClearButton ? "pr-7" : ""} ${sizeClasses} ${fontClass} ${errorClasses} ${className}`}
          {...props}
        />
        {hasClearButton && (
          <button
            type="button"
            onClick={onClear}
            className="absolute right-1.5 p-0.5 text-muted hover:text-primary hover:bg-hover rounded transition-colors cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
        {!hasClearButton && rightIcon && (
          <div className="absolute right-2 flex items-center pointer-events-none text-muted shrink-0">
            {rightIcon}
          </div>
        )}
      </div>
    )
  },
)

Input.displayName = "Input"
