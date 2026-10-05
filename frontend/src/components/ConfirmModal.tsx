import React, { useState } from "react"
import { AlertTriangle } from "lucide-react"
import { SqlPreview } from "./SqlPreview"
import { Button } from "./ui/Button"
import { Modal } from "./ui/Modal"

interface ConfirmModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  message: string
  sqlPreview?: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => Promise<void>
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  onClose,
  title,
  message,
  sqlPreview,
  confirmLabel = "Confirm",
  danger = true,
  onConfirm,
}) => {
  const [isExecuting, setIsExecuting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleConfirm = async () => {
    setIsExecuting(true)
    setError(null)
    try {
      await onConfirm()
      onClose()
    } catch (err: any) {
      setError(err?.message || String(err))
    } finally {
      setIsExecuting(false)
    }
  }

  const footer = (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={onClose}
        disabled={isExecuting}
      >
        Cancel
      </Button>
      <Button
        variant={danger ? "danger" : "primary"}
        size="sm"
        onClick={handleConfirm}
        isLoading={isExecuting}
      >
        {confirmLabel}
      </Button>
    </>
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      icon={danger ? <AlertTriangle className="w-4 h-4 text-status-danger" /> : undefined}
      maxWidth="max-w-md"
      className="rounded-md shadow-2xl font-ui"
      footer={footer}
    >
      <div className="space-y-3">
        <p className="text-xs text-secondary leading-relaxed">{message}</p>

        {sqlPreview && (
          <SqlPreview sql={sqlPreview} title="SQL TO EXECUTE" />
        )}

        {error && (
          <div className="p-2.5 rounded bg-status-danger-bg border border-status-danger/30 text-status-danger text-xs font-mono">
            {error}
          </div>
        )}
      </div>
    </Modal>
  )
}
