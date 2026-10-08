# Quartz Database Studio

> **A high-performance, memory-efficient desktop database IDE built with Go, Wails v3, and React.**

---

## 1. Overview & Architecture

Quartz is designed from the ground up to solve the core architectural flaw of traditional database IDEs: **excessive memory consumption**.

- **JVM-based IDEs** (such as DataGrip and DBeaver) carry high JVM heap and full IDE framework baselines, consuming 1GB+ RAM even at idle.
- **Electron-based clients** bundle an entire Chromium instance per app window, inflating RAM and CPU baseline usage.

Quartz eliminates both runtimes by utilizing **Wails v3** (compiling a native Go backend paired with the operating system's native WebKit/WebView2 engine) and enforcing **tupled streaming IPC** to guarantee minimal memory overhead regardless of query result volume.

```
┌─────────────────────────────────────────────────────────────┐
│                 Quartz Webview Frontend                     │
│    (React 18 + TypeScript + Tailwind CSS + Lucide Icons)    │
└──────────────────────────────┬──────────────────────────────┘
                               │ Wails v3 IPC Bridge
                               │ (Tupled / Columnar JSON Serialization)
┌──────────────────────────────▼──────────────────────────────┐
│                    Wails Transport Layer                    │
│            (internal/transport/wails/DatabaseService)       │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│                 Connection Manager Service                  │
│               (internal/service/ConnectionManager)          │
├──────────────────────────────┬──────────────────────────────┤
│  OS Keychain Credential Store │  Local Connection Store      │
│    (internal/security)       │    (internal/storage)        │
│  - Passwords in OS Keychain  │  - Sanitized configs in JSON │
└──────────────────────────────┴──────────────────────────────┘
                               │ Engine Interface
                               │ (Connect, Ping, ExecuteQuery)
┌──────────────────────────────▼──────────────────────────────┐
│                  Database Driver Layer                      │
│   ┌─────────────────────┐  ┌─────────────┐  ┌────────────┐   │
│   │   PostgresEngine    │  │ MySQLEngine │  │SQLiteEngine│   │
│   │ (jackc/pgx/v5/pool) │  │  (Upcoming) │  │ (Upcoming) │   │
│   └─────────────────────┘  └─────────────┘  └────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Tech Stack

| Layer | Technology | Rationale |
|---|---|---|
| **App Shell** | **Wails v3 (`v3.0.0-beta.20`)** | Native OS WebKit rendering without Chromium bundling; multi-window support. |
| **Backend Core** | **Go 1.24+ (`go1.26.3 darwin/arm64`)** | High concurrency, lean garbage collection, sub-millisecond execution dispatch. |
| **PostgreSQL Driver** | **`github.com/jackc/pgx/v5`** | Native pgx connection pool (`pgxpool`), binary protocol decoding, cancellation contexts. |
| **Credential Security** | **`github.com/zalando/go-keyring`** | Native macOS Keychain Services / Windows Credential Manager integration. |
| **Frontend Framework** | **React 18 + TypeScript** | Strongly-typed UI layer consuming generated Wails bindings. |
| **Styling** | **Tailwind CSS v4 (`@tailwindcss/vite`)** | Warm-editorial dark theme tokens (`#141413`, `#FAF9F5`, `#4FA39C`). |
| **Package Manager** | **PNPM (`pnpm v11`)** | Fast, disk-efficient package management. |

---

## 3. Data Models & IPC Contracts

To prevent memory amplification over the webview IPC boundary, Quartz avoids serializing row objects `[{"col": "val"}]` (which duplicate keys across thousands of rows). Instead, it transmits a **tupled array** with column metadata:

### `QueryResult`
```typescript
interface QueryResult {
  columns: ColumnDef[];        // Column metadata (name, type, nullable)
  rows: any[][];               // Array of value tuples: [[row1_c1, row1_c2], [row2_c1, row2_c2]]
  rowsAffected: number;        // DML affected row count
  durationMs: number;          // High-precision execution duration (ms)
  hasMore: boolean;            // Indicates if batch limit was reached
  truncated: boolean;          // True if rows exceeded max buffer
  executionError?: string;     // Backend database error message if failed
}
```

### `ConnectionConfig`
```typescript
interface ConnectionConfig {
  id: string;                  // Unique UUID
  name: string;                // User-friendly connection label
  engine: EngineType;          // 'postgres' | 'mysql' | 'sqlite'
  host: string;                // Server host
  port: number;                // Server port (e.g. 5432)
  database: string;            // Target database name
  user: string;                // Auth username
  password?: string;           // Optional cleartext password for transport
  sslMode: SSLMode;            // 'disable' | 'require' | 'verify-ca' | 'verify-full'
  savePassword: boolean;       // If true, stores secret in OS Keychain
}
```

---

## 4. API & IPC Reference

Exported from `internal/transport/wails/DatabaseService` to TypeScript bindings:

### `TestConnection(cfg: ConnectionConfig): Promise<TestConnectionResult>`
Performs a transient connection attempt, executes `SELECT version();`, measures round-trip latency, and returns connection status without establishing a persistent session.

### `Connect(cfg: ConnectionConfig): Promise<string>`
Establishes a connection pool via `pgxpool.Pool`, securely saves credentials in OS Keychain if enabled, registers the connection in the active connection registry, and returns the session `connID`.

### `Disconnect(connID: string): Promise<void>`
Terminates all open connections in the pool and unregisters the session.

### `ExecuteQuery(connID: string, sqlQuery: string, limit: number): Promise<QueryResult>`
Executes an arbitrary SQL query against the active pool. Enforces context timeout (default 30s) and row limit truncation (default 1,000 rows) with millisecond execution profiling.

### `ListDatabases(connID: string): Promise<DatabaseInfo[]>`
Queries all accessible non-template databases on the server via `pg_database` along with pretty-printed database storage size (`pg_size_pretty(pg_database_size(datname))`) and active session flags.

### `ListSchemas(connID: string): Promise<SchemaInfo[]>`
Queries user-accessible schemas (excluding internal catalogs like `pg_catalog` and `information_schema`) with real-time aggregated counts of base tables and views.

### `ListTables(connID: string, schema: string): Promise<TableInfo[]>`
Enumerates all tables and views within the specified schema namespace, querying column count, relation size (`pg_total_relation_size`), and estimated row count (`pg_class.reltuples`) without running slow sequential scans.

### `GetTableDetails(connID: string, schema: string, table: string): Promise<TableDetails>`
Extracts deep structural metadata for a table:
- **Columns**: Name, PostgreSQL data type, nullability, defaults, ordinal position, and PK/FK markers.
- **Constraints**: Primary keys, foreign key references (`foreignTable`, `foreignColumn`), and check constraint clauses (`pg_get_constraintdef`).
- **Indexes**: Index name, column list, index method (`btree`, `hash`, `gin`, etc.), uniqueness, and primary index flags.
- **DDL**: Reconstructed SQL `CREATE TABLE` script generated on-the-fly.

### `ListSavedConnections(): Promise<ConnectionConfig[]>`
Retrieves all locally saved connection configurations from the OS application configuration directory (`~/Library/Application Support/quartz/connections.json` on macOS). If a connection has `savePassword: true`, its password is automatically fetched from the native OS Keychain and rehydrated into the struct.

### `SaveConnection(cfg: ConnectionConfig): Promise<void>`
Persists the connection configuration. Passwords are saved directly to the OS Keychain (if `savePassword` is true) and explicitly scrubbed (`cfg.Password = ""`) before writing to the local JSON configuration file.

### `DeleteConnection(id: string): Promise<void>`
Removes the connection configuration from the local JSON store and purges any associated secrets from the OS Keychain.

---

## 5. Local Development & Build Instructions

### Prerequisites
- **Go**: `1.24+` installed
- **Node.js**: `v22.13+` (recommended via `nvm use 22`)
- **PNPM**: `pnpm v11+`
- **Wails v3 CLI**: `wails3` installed in `~/go/bin`

### 1. Install Dependencies
```bash
# Frontend
cd frontend
pnpm install
```

### 2. Generate Wails Bindings
Whenever Go methods or domain models change:
```bash
wails3 generate bindings -ts -i
```

### 3. Run in Development Mode
```bash
# In the quartz root directory
wails3 dev
```
This boots the Vite dev server on port `9245` with hot reloading and mounts the native WebKit desktop window.

### 4. Build Production Executable
```bash
# Build frontend
cd frontend
pnpm build
cd ..

# Build compiled desktop binary
go build -o bin/quartz .
```

### 5. Running Automated Unit Tests
```bash
go test -v ./internal/...
```

---

## 6. Project Directory Layout

```
quartz/
├── bin/                        # Compiled executable output
├── build/                      # App packaging, icons, and build configs
├── cmd/                        # CLI or server entrypoints
├── frontend/                   # React + TypeScript webview client
│   ├── bindings/               # Generated Wails IPC client code
│   ├── src/
│   │   ├── components/         # Modular UI widgets
│   │   ├── types/              # Database domain TypeScript interfaces
│   │   ├── App.tsx             # Main workbench and connection manager
│   │   ├── index.css           # Tailwind v4 theme tokens
│   │   └── main.tsx            # React entrypoint
│   ├── package.json            # Managed exclusively via PNPM
│   └── vite.config.ts          # Vite bundler + Tailwind v4 + Wails plugin
├── internal/
│   ├── domain/                 # Core entities (ConnectionConfig, QueryResult)
│   ├── driver/                 # Driver interfaces
│   │   └── postgres/           # pgx/v5 pool & type normalization
│   ├── security/               # OS Keychain Services integration
│   ├── service/                # ConnectionManager coordinator
│   ├── storage/                # JSON store for sanitized connection profiles
│   └── transport/wails/        # Wails IPC DatabaseService bindings
├── go.mod
├── go.sum
├── main.go                     # Desktop application entrypoint & window lifecycle
├── Taskfile.yml                # Task runner configuration (using pnpm runner)
└── README.md
```
