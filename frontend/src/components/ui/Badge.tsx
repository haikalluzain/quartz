import React from "react"

export type BadgeVariant =
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral"

export type BadgeSize = "micro" | "sm"

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
  size?: BadgeSize
  dot?: boolean
}

const variantStyles: Record<BadgeVariant, { badge: string; dot: string }> = {
  accent: {
    badge: "bg-accent-subtle text-accent border border-accent/25",
    dot: "bg-accent",
  },
  success: {
    badge: "bg-status-success-bg text-status-success border border-status-success/25",
    dot: "bg-status-success",
  },
  warning: {
    badge: "bg-status-warning-bg text-status-warning border border-status-warning/25",
    dot: "bg-status-warning",
  },
  danger: {
    badge: "bg-status-danger-bg text-status-danger border border-status-danger/25",
    dot: "bg-status-danger",
  },
  info: {
    badge: "bg-status-info-bg text-status-info border border-status-info/25",
    dot: "bg-status-info",
  },
  neutral: {
    badge: "bg-elevated text-secondary border border-border-base",
    dot: "bg-muted",
  },
}

export const Badge: React.FC<BadgeProps> = ({
  variant = "neutral",
  size = "sm",
  dot = false,
  className = "",
  children,
  ...props
}) => {
  const styles = variantStyles[variant]
  const sizeClass =
    size === "micro"
      ? "text-[10px] px-1 py-0.2 gap-1 rounded"
      : "text-[11px] px-1.5 py-0.5 gap-1.5 rounded"

  return (
    <span
      className={`inline-flex items-center font-mono font-medium leading-none select-none ${styles.badge} ${sizeClass} ${className}`}
      {...props}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  )
}
