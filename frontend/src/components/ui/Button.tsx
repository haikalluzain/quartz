import React from "react"
import { Loader2 } from "lucide-react"

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger"
export type ButtonSize = "xs" | "sm" | "md" | "icon-xs" | "icon-sm" | "icon-md"

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  isLoading?: boolean
  leftIcon?: React.ReactNode
  rightIcon?: React.ReactNode
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: "bg-accent text-[#141413] hover:bg-accent-hover active:bg-accent-active font-medium shadow-xs disabled:opacity-40 disabled:pointer-events-none",
  secondary: "bg-elevated text-primary border border-border-base hover:bg-hover hover:border-border-hover disabled:opacity-40 disabled:pointer-events-none",
  outline: "bg-transparent text-primary border border-border-base hover:bg-hover hover:border-border-hover disabled:opacity-40 disabled:pointer-events-none",
  ghost: "bg-transparent text-muted hover:text-primary hover:bg-hover disabled:opacity-40 disabled:pointer-events-none",
  danger: "bg-status-danger-bg text-status-danger border border-status-danger/30 hover:bg-status-danger/25 active:bg-status-danger/30 disabled:opacity-40 disabled:pointer-events-none",
}

const sizeStyles: Record<ButtonSize, string> = {
  xs: "h-6 px-2 text-[11px] gap-1 rounded",
  sm: "h-7 px-2.5 text-xs gap-1.5 rounded",
  md: "h-8 px-3 text-xs gap-2 rounded",
  "icon-xs": "w-6 h-6 p-0 flex items-center justify-center shrink-0 rounded",
  "icon-sm": "w-7 h-7 p-0 flex items-center justify-center shrink-0 rounded",
  "icon-md": "w-8 h-8 p-0 flex items-center justify-center shrink-0 rounded",
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "secondary",
      size = "sm",
      isLoading = false,
      leftIcon,
      rightIcon,
      disabled,
      className = "",
      children,
      ...props
    },
    ref,
  ) => {
    const isIconOnly = size.startsWith("icon-")

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`inline-flex items-center justify-center transition-colors font-ui select-none cursor-pointer whitespace-nowrap outline-none ${
          variantStyles[variant]
        } ${sizeStyles[size]} ${className}`}
        {...props}
      >
        {isLoading ? (
          <Loader2 className={`${size === "xs" || size === "icon-xs" ? "w-3 h-3" : "w-3.5 h-3.5"} animate-spin`} />
        ) : (
          leftIcon
        )}
        {!isIconOnly && children}
        {!isLoading && rightIcon}
      </button>
    )
  },
)

Button.displayName = "Button"
