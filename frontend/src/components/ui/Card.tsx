import React from "react"

export type CardVariant = "surface" | "elevated" | "subtle"

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant
}

const variantStyles: Record<CardVariant, string> = {
  surface: "bg-surface border border-border-base rounded",
  elevated: "bg-elevated border border-border-base rounded shadow-xs",
  subtle: "bg-base border border-border-subtle rounded",
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ variant = "surface", className = "", children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={`${variantStyles[variant]} ${className}`}
        {...props}
      >
        {children}
      </div>
    )
  },
)

Card.displayName = "Card"
