import React from "react"
import { SqlEditor } from "../SqlEditor"

interface DdlSubTabProps {
  ddl: string
  engine?: string
}

export const DdlSubTab: React.FC<DdlSubTabProps> = ({ ddl, engine }) => {
  return (
    <div className="flex-1 overflow-hidden bg-base">
      <SqlEditor value={ddl} readOnly={true} engine={engine} showRunGutter={false} />
    </div>
  )
}
