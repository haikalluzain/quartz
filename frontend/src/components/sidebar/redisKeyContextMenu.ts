export interface RedisKeyMenuItemDef {
  label: string
  shortcut?: string
  danger?: boolean
  divider?: boolean
  iconName?: "eye" | "pencil" | "copy" | "fileCode" | "clock" | "terminal" | "trash" | "plus"
}

export function getRedisKeyMenuDefinitions(): RedisKeyMenuItemDef[] {
  return [
    { label: "Open Key", shortcut: "Enter", iconName: "eye" },
    { label: "Edit Value", shortcut: "E", iconName: "pencil" },
    { label: "New Key...", iconName: "plus" },
    { label: "Copy Key Name", shortcut: "⌘C", iconName: "copy" },
    { label: "Copy Value", iconName: "fileCode" },
    { label: "", divider: true },
    { label: "Set TTL", iconName: "clock" },
    { label: "Rename", iconName: "pencil" },
    { label: "New CLI Console", shortcut: "⌘L", iconName: "terminal" },
    { label: "", divider: true },
    { label: "Drop", shortcut: "⌫", danger: true, iconName: "trash" },
  ]
}

export function buildRedisKeyContextMenuBase(options?: {
  table?: { name: string; type?: string }
  dbName?: string
  sourceId?: string
}): RedisKeyMenuItemDef[] {
  return getRedisKeyMenuDefinitions()
}
