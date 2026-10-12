export interface DropCommandOptions {
  engine?: string
  level: "table" | "schema" | "database"
  name: string
  dbName?: string
  schemaName?: string
  keys?: string[] // For Redis database keys or SQLite database tables
  qualify?: "auto" | "always" | "never"
  cascade?: boolean
  reformat?: boolean
}

/**
 * Builds dialect-accurate DROP statements across PostgreSQL, MySQL/MariaDB, SQLite, and Redis.
 */
export function buildDropCommand(options: DropCommandOptions): string {
  const {
    engine = "postgres",
    level,
    name,
    dbName,
    schemaName,
    keys = [],
    qualify = "auto",
    cascade = false,
  } = options

  const rawEngine = (engine || "").toLowerCase()
  const isRedis = rawEngine.includes("redis")
  const isMySQL = rawEngine.includes("mysql") || rawEngine.includes("mariadb")
  const isSQLite = rawEngine.includes("sqlite")

  // 1. Redis Drops
  if (isRedis) {
    if (level === "table") {
      return `DEL "${name}"`
    }
    if (level === "database") {
      if (!keys || keys.length === 0) {
        return `-- Database ${name} contains no keys to drop`
      }
      return keys.map((k) => `DEL "${k}"`).join("\n")
    }
    return `DEL "${name}"`
  }

  // 2. SQLite Drops
  if (isSQLite) {
    if (level === "table") {
      return `DROP TABLE "${name}";`
    }
    if (level === "database") {
      if (!keys || keys.length === 0) {
        return `-- Database contains no tables to drop`
      }
      return keys.map((tbl) => `DROP TABLE "${tbl}";`).join("\n")
    }
    return `DROP TABLE "${name}";`
  }

  // 3. MySQL / MariaDB Drops
  if (isMySQL) {
    if (level === "table") {
      let target = `\`${name}\``
      if (qualify !== "never" && dbName) {
        target = `\`${dbName}\`.\`${name}\``
      }
      return `DROP TABLE ${target};`
    }
    // In MySQL, Schema and Database are synonymous
    return `DROP DATABASE \`${name}\`;`
  }

  // 4. PostgreSQL Drops
  if (level === "table") {
    let target = `"${name}"`
    if (qualify !== "never") {
      const sc = schemaName || "public"
      target = `"${sc}"."${name}"`
    }
    return cascade ? `DROP TABLE ${target} CASCADE;` : `DROP TABLE ${target};`
  }

  if (level === "schema") {
    return cascade ? `DROP SCHEMA "${name}" CASCADE;` : `DROP SCHEMA "${name}";`
  }

  if (level === "database") {
    return cascade ? `DROP DATABASE "${name}" WITH (FORCE);` : `DROP DATABASE "${name}";`
  }

  return `DROP TABLE "${name}";`
}
