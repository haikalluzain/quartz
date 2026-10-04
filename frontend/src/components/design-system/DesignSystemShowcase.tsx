import React, { useState } from "react"
import {
  X,
  Palette,
  Play,
  Save,
  Search,
  Plus,
  Trash2,
  Sliders,
  Terminal,
} from "lucide-react"
import {
  Button,
  Input,
  Badge,
  Card,
  Tabs,
  TableHeaderCell,
  TableDataCell,
  TableRow,
} from "../ui"

interface DesignSystemShowcaseProps {
  isOpen: boolean
  onClose: () => void
}

export const DesignSystemShowcase: React.FC<DesignSystemShowcaseProps> = ({
  isOpen,
  onClose,
}) => {
  const [activeSection, setActiveSection] = useState<
    "colors" | "typography" | "buttons" | "inputs" | "badges" | "cards" | "table"
  >("colors")

  const [inputSample, setInputSample] = useState("SELECT * FROM users;")
  const [btnLoading, setBtnLoading] = useState(false)

  if (!isOpen) return null

  const colorTokens = [
    {
      group: "Backgrounds (Surfaces)",
      items: [
        { name: "bg-base", hex: "#141413", usage: "Main canvas, editor background, terminal" },
        { name: "bg-surface", hex: "#181816", usage: "Header, sidebar, status bar, toolbars" },
        { name: "bg-elevated", hex: "#1F1E1B", usage: "Cards, modals, dropdown popovers, table headers" },
        { name: "bg-hover", hex: "#262522", usage: "Hover state for tree nodes, table rows, menu items" },
      ],
    },
    {
      group: "Borders",
      items: [
        { name: "border-base", hex: "#282723", usage: "Primary structural splitters and modal panels" },
        { name: "border-subtle", hex: "#201F1C", usage: "Grid cell borders, list item separators" },
        { name: "border-hover", hex: "#383631", usage: "Hover borders on interactive inputs and buttons" },
        { name: "border-accent", hex: "#4FA39C", usage: "Active focus rings and selected indicator lines" },
      ],
    },
    {
      group: "Typography / Content",
      items: [
        { name: "text-primary", hex: "#FAF9F5", usage: "Primary headings, active values, high contrast" },
        { name: "text-secondary", hex: "#B5B2AA", usage: "Column names, secondary labels, modal body" },
        { name: "text-muted", hex: "#78756D", usage: "Descriptions, inactive tabs, keyboard shortcuts" },
        { name: "text-faint", hex: "#54524B", usage: "Input placeholders, NULL indicators, disabled text" },
      ],
    },
    {
      group: "Brand & Status Accents",
      items: [
        { name: "accent (Teal)", hex: "#4FA39C", usage: "Primary actions, active navigation items" },
        { name: "status-success (Sage)", hex: "#7E9F85", usage: "Connected status, successful executions" },
        { name: "status-warning (Ochre)", hex: "#C4A470", usage: "Modified cells, unsaved changes, notices" },
        { name: "status-danger (Brick)", hex: "#C97A72", usage: "Destructive actions, error alerts, failures" },
        { name: "status-info (Slate Blue)", hex: "#7A9BB8", usage: "Informational badges, schema views" },
      ],
    },
  ]

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-[3px] flex items-center justify-center p-6 select-none wails-no-drag font-ui"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[88vh] bg-surface border border-border-base rounded-md shadow-2xl flex flex-col overflow-hidden animate-in fade-in duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border-base bg-elevated/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded bg-accent-subtle border border-accent/30 flex items-center justify-center text-accent">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-primary leading-tight">
                Quartz Design System Gallery
              </h2>
              <p className="text-[11px] text-muted">
                Standardized design tokens, controls, and components for native desktop ergonomics
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-muted hover:text-primary hover:bg-hover transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <Tabs
          variant="pill"
          activeId={activeSection}
          onSelect={(id) => setActiveSection(id as any)}
          className="h-10 px-1"
          items={[
            { id: "colors", label: "Color Tokens" },
            { id: "typography", label: "Typography" },
            { id: "buttons", label: "Buttons & Actions" },
            { id: "inputs", label: "Inputs & Forms" },
            { id: "badges", label: "Badges & Pills" },
            { id: "cards", label: "Cards & Panels" },
            { id: "table", label: "Data Grid Primitives" },
          ]}
        />

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 select-text">
          {/* 1. COLORS */}
          {activeSection === "colors" && (
            <div className="space-y-6">
              {colorTokens.map((sec) => (
                <div key={sec.group} className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                    {sec.group}
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {sec.items.map((token) => (
                      <div
                        key={token.name}
                        className="p-3 rounded bg-base border border-border-base flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <span
                            className="w-8 h-8 rounded border border-border-base shrink-0 shadow-inner"
                            style={{ backgroundColor: token.hex }}
                          />
                          <span className="text-[11px] font-mono text-muted">
                            {token.hex}
                          </span>
                        </div>
                        <div>
                          <div className="font-mono text-xs font-medium text-primary">
                            {token.name}
                          </div>
                          <div className="text-[10px] text-muted leading-tight mt-1">
                            {token.usage}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 2. TYPOGRAPHY */}
          {activeSection === "typography" && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                  Scale & Hierarchy (Dense Desktop Ergonomics)
                </h3>
                <div className="p-4 rounded bg-base border border-border-base space-y-4">
                  <div className="flex items-baseline justify-between border-b border-border-subtle pb-3">
                    <div>
                      <span className="text-base font-semibold text-primary">
                        Header Title (16px)
                      </span>
                      <p className="text-[11px] text-muted">Modal titles, empty state greetings</p>
                    </div>
                    <code className="text-[11px] font-mono text-muted">text-base font-semibold</code>
                  </div>

                  <div className="flex items-baseline justify-between border-b border-border-subtle pb-3">
                    <div>
                      <span className="text-sm font-medium text-primary">
                        Subheading / Panel Title (14px)
                      </span>
                      <p className="text-[11px] text-muted">Section dividers, dialog categories</p>
                    </div>
                    <code className="text-[11px] font-mono text-muted">text-sm font-medium</code>
                  </div>

                  <div className="flex items-baseline justify-between border-b border-border-subtle pb-3">
                    <div>
                      <span className="text-xs text-primary font-ui">
                        UI Body (12px) - Standard interface text for buttons and tree nodes
                      </span>
                      <p className="text-[11px] text-muted">Default application font</p>
                    </div>
                    <code className="text-[11px] font-mono text-muted">text-xs font-ui</code>
                  </div>

                  <div className="flex items-baseline justify-between border-b border-border-subtle pb-3">
                    <div>
                      <span className="text-xs text-primary font-mono">
                        SELECT * FROM users WHERE status = 'active';
                      </span>
                      <p className="text-[11px] text-muted">Data cells, SQL consoles, database identifiers</p>
                    </div>
                    <code className="text-[11px] font-mono text-muted">text-xs font-mono</code>
                  </div>

                  <div className="flex items-baseline justify-between border-b border-border-subtle pb-3">
                    <div>
                      <span className="text-[11px] text-secondary">
                        Caption Label (11px) - Field descriptors and column data types
                      </span>
                      <p className="text-[10px] text-muted">Input helper labels, schema breadcrumbs</p>
                    </div>
                    <code className="text-[11px] font-mono text-muted">text-[11px]</code>
                  </div>

                  <div className="flex items-baseline justify-between">
                    <div>
                      <span className="text-[10px] text-muted font-mono uppercase tracking-wider">
                        MICRO STATS (10px) - Status bar telemetry and shortcuts
                      </span>
                      <p className="text-[10px] text-muted">Keyboard pills, row counts, badges</p>
                    </div>
                    <code className="text-[11px] font-mono text-muted">text-[10px] font-mono</code>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. BUTTONS */}
          {activeSection === "buttons" && (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                    Button Variants & Standard Control Heights
                  </h3>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setBtnLoading((prev) => !prev)}
                  >
                    Toggle Loading: {btnLoading ? "ON" : "OFF"}
                  </Button>
                </div>

                <div className="p-4 rounded bg-base border border-border-base space-y-4">
                  {/* Variant Matrix */}
                  <div className="grid grid-cols-5 gap-3 items-center">
                    <span className="text-[11px] font-mono text-muted">Primary (Solid)</span>
                    <Button variant="primary" size="md" isLoading={btnLoading} leftIcon={<Play className="w-3.5 h-3.5" />}>
                      Run Query
                    </Button>
                    <Button variant="primary" size="sm" isLoading={btnLoading}>
                      Connect
                    </Button>
                    <Button variant="primary" size="xs" isLoading={btnLoading}>
                      Save
                    </Button>
                    <Button variant="primary" size="icon-sm" isLoading={btnLoading}>
                      <Plus className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-5 gap-3 items-center">
                    <span className="text-[11px] font-mono text-muted">Secondary</span>
                    <Button variant="secondary" size="md" isLoading={btnLoading} leftIcon={<Save className="w-3.5 h-3.5" />}>
                      Save Changes
                    </Button>
                    <Button variant="secondary" size="sm" isLoading={btnLoading}>
                      Test Connection
                    </Button>
                    <Button variant="secondary" size="xs" isLoading={btnLoading}>
                      Inspect
                    </Button>
                    <Button variant="secondary" size="icon-sm" isLoading={btnLoading}>
                      <Sliders className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-5 gap-3 items-center">
                    <span className="text-[11px] font-mono text-muted">Outline</span>
                    <Button variant="outline" size="md" isLoading={btnLoading}>
                      Outline MD
                    </Button>
                    <Button variant="outline" size="sm" isLoading={btnLoading}>
                      Outline SM
                    </Button>
                    <Button variant="outline" size="xs" isLoading={btnLoading}>
                      Outline XS
                    </Button>
                    <Button variant="outline" size="icon-sm" isLoading={btnLoading}>
                      <Terminal className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-5 gap-3 items-center">
                    <span className="text-[11px] font-mono text-muted">Ghost</span>
                    <Button variant="ghost" size="md" isLoading={btnLoading}>
                      Cancel Action
                    </Button>
                    <Button variant="ghost" size="sm" isLoading={btnLoading}>
                      Dismiss
                    </Button>
                    <Button variant="ghost" size="xs" isLoading={btnLoading}>
                      Clear
                    </Button>
                    <Button variant="ghost" size="icon-sm" isLoading={btnLoading}>
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-5 gap-3 items-center">
                    <span className="text-[11px] font-mono text-muted">Danger</span>
                    <Button variant="danger" size="md" isLoading={btnLoading} leftIcon={<Trash2 className="w-3.5 h-3.5" />}>
                      Drop Table
                    </Button>
                    <Button variant="danger" size="sm" isLoading={btnLoading}>
                      Delete Row
                    </Button>
                    <Button variant="danger" size="xs" isLoading={btnLoading}>
                      Disconnect
                    </Button>
                    <Button variant="danger" size="icon-sm" isLoading={btnLoading}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. INPUTS */}
          {activeSection === "inputs" && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                  Input Form Controls & Height Pairing
                </h3>
                <div className="p-4 rounded bg-base border border-border-base space-y-4 max-w-xl">
                  <div>
                    <label className="block text-[11px] text-muted mb-1 font-medium font-ui">
                      Filter Input (sm: h-7, 28px)
                    </label>
                    <Input
                      inputSize="sm"
                      leftIcon={<Search className="w-3.5 h-3.5" />}
                      isClearable
                      onClear={() => setInputSample("")}
                      value={inputSample}
                      onChange={(e) => setInputSample(e.target.value)}
                      placeholder="Filter tables or columns..."
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-muted mb-1 font-medium font-ui">
                      Form Input (md: h-8, 32px)
                    </label>
                    <Input
                      inputSize="md"
                      variant="sans"
                      placeholder="e.g. Production Cluster"
                      defaultValue="Main Postgres Primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-muted mb-1 font-medium font-ui">
                      Monospace Connection Input (md: h-8, 32px)
                    </label>
                    <Input
                      inputSize="md"
                      variant="mono"
                      placeholder="5432"
                      defaultValue="5432"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-status-danger mb-1 font-medium font-ui">
                      Error State Input
                    </label>
                    <Input
                      inputSize="md"
                      error
                      defaultValue="invalid_host_address:99999"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. BADGES */}
          {activeSection === "badges" && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                  Badges & Metadata Tags (Categorical Flags Only)
                </h3>
                <div className="p-4 rounded bg-base border border-border-base space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="w-24 text-[11px] font-mono text-muted">sm (default):</span>
                    <Badge variant="accent" dot>PostgreSQL</Badge>
                    <Badge variant="success" dot>Connected</Badge>
                    <Badge variant="warning" dot>Modified (3)</Badge>
                    <Badge variant="danger" dot>Connection Failed</Badge>
                    <Badge variant="info">VIEW</Badge>
                    <Badge variant="neutral">MATERIALIZED VIEW</Badge>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="w-24 text-[11px] font-mono text-muted">micro (dense):</span>
                    <Badge size="micro" variant="accent">PK</Badge>
                    <Badge size="micro" variant="success">OK</Badge>
                    <Badge size="micro" variant="warning">DIRTY</Badge>
                    <Badge size="micro" variant="danger">ERR</Badge>
                    <Badge size="micro" variant="info">FK</Badge>
                    <Badge size="micro" variant="neutral">12 rows</Badge>
                  </div>
                </div>
              </div>

              {/* Badges vs Plain Data Values */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                  Data Values (Unboxed Monospace Text)
                </h3>
                <div className="p-4 rounded bg-base border border-border-base">
                  <p className="text-xs text-muted mb-3 font-ui">
                    Data types and boolean cell values must never be boxed in pill badges. Use unboxed monospace syntax coloring.
                  </p>
                  <div className="flex items-center gap-4 font-mono text-xs">
                    <span className="text-muted">Types:</span>
                    <span className="text-accent">integer</span>
                    <span className="text-accent">varchar(255)</span>
                    <span className="text-accent">timestamp</span>
                    <span className="text-muted ml-3">Booleans:</span>
                    <span className="text-status-success">true</span>
                    <span className="text-status-danger">false</span>
                    <span className="text-muted ml-3">Index:</span>
                    <span className="text-muted text-[11px] uppercase">btree</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 6. CARDS */}
          {activeSection === "cards" && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                  Card & Panel Elevation Levels
                </h3>
                <div className="grid grid-cols-3 gap-4">
                  <Card variant="surface" className="p-4">
                    <h4 className="text-xs font-semibold text-primary mb-1">Surface Card</h4>
                    <p className="text-[11px] text-muted">
                      Base container matching sidebar and status bar tone (`bg-surface`).
                    </p>
                  </Card>

                  <Card variant="elevated" className="p-4">
                    <h4 className="text-xs font-semibold text-primary mb-1">Elevated Card</h4>
                    <p className="text-[11px] text-muted">
                      Elevated popover container with slight shadow (`bg-elevated`).
                    </p>
                  </Card>

                  <Card variant="subtle" className="p-4">
                    <h4 className="text-xs font-semibold text-primary mb-1">Subtle Container</h4>
                    <p className="text-[11px] text-muted">
                      Dark recessed container for code blocks and preview areas (`bg-base`).
                    </p>
                  </Card>
                </div>
              </div>
            </div>
          )}

          {/* 7. DATA GRID */}
          {activeSection === "table" && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                  Dense Table / Data Grid Primitives (DataGrip Aligned)
                </h3>
                <div className="rounded border border-border-base overflow-hidden">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <TableHeaderCell isSorted="asc">id (int8)</TableHeaderCell>
                        <TableHeaderCell>email (varchar)</TableHeaderCell>
                        <TableHeaderCell>created_at (timestamptz)</TableHeaderCell>
                        <TableHeaderCell>role (enum)</TableHeaderCell>
                        <TableHeaderCell>metadata (jsonb)</TableHeaderCell>
                      </tr>
                    </thead>
                    <tbody>
                      <TableRow isSelected>
                        <TableDataCell>1</TableDataCell>
                        <TableDataCell>admin@quartz.io</TableDataCell>
                        <TableDataCell>2026-09-25 08:30:00+00</TableDataCell>
                        <TableDataCell>superadmin</TableDataCell>
                        <TableDataCell>{"{\"tier\": \"internal\"}"}</TableDataCell>
                      </TableRow>
                      <TableRow isEven>
                        <TableDataCell>2</TableDataCell>
                        <TableDataCell isModified>developer@quartz.io (Pending)</TableDataCell>
                        <TableDataCell>2026-09-24 14:15:22+00</TableDataCell>
                        <TableDataCell>developer</TableDataCell>
                        <TableDataCell isNull />
                      </TableRow>
                      <TableRow>
                        <TableDataCell>3</TableDataCell>
                        <TableDataCell>analyst@quartz.io</TableDataCell>
                        <TableDataCell>2026-09-23 09:12:00+00</TableDataCell>
                        <TableDataCell>viewer</TableDataCell>
                        <TableDataCell>{"{\"teams\": [\"data\"]}"}</TableDataCell>
                      </TableRow>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border-base bg-elevated/40 flex items-center justify-between text-[11px] font-mono text-muted shrink-0">
          <span>Quartz UI Design System • Phase 5 Visual Reference</span>
          <Button size="xs" variant="primary" onClick={onClose}>
            Close Showcase
          </Button>
        </div>
      </div>
    </div>
  )
}
