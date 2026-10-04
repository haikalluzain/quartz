import React from "react"
import postgresSvg from "../../assets/icons/postgresql.svg"
import mysqlSvg from "../../assets/icons/mysql.svg"
import redisSvg from "../../assets/icons/redis.svg"
import sqliteSvg from "../../assets/icons/sqlite.svg"

interface IconProps {
  className?: string
  size?: number
}

// Attached Official PostgreSQL Elephant Brand Icon
export const PostgresIcon: React.FC<IconProps> = ({
  className = "w-4 h-4",
  size,
}) => (
  <img
    src={postgresSvg}
    alt="PostgreSQL"
    width={size}
    height={size}
    className={`${className} object-contain inline-block shrink-0 select-none`}
  />
)

// Attached Official MySQL Dolphin Brand Icon
export const MySQLIcon: React.FC<IconProps> = ({
  className = "w-4 h-4",
  size,
}) => (
  <img
    src={mysqlSvg}
    alt="MySQL"
    width={size}
    height={size}
    className={`${className} object-contain inline-block shrink-0 select-none`}
  />
)

// Attached Official Redis Brand Icon
export const RedisIcon: React.FC<IconProps> = ({
  className = "w-4 h-4",
  size,
}) => (
  <img
    src={redisSvg}
    alt="Redis"
    width={size}
    height={size}
    className={`${className} object-contain inline-block shrink-0 select-none`}
  />
)

// Official SQLite Feather Brand Icon
export const SQLiteIcon: React.FC<IconProps> = ({
  className = "w-4 h-4",
  size,
}) => (
  <img
    src={sqliteSvg}
    alt="SQLite"
    width={size}
    height={size}
    className={`${className} object-contain inline-block shrink-0 select-none`}
  />
)

// Helper function to dynamically obtain official database icon by engine string
export const getDatabaseBrandIcon = (
  engine?: string,
  className = "w-4 h-4",
) => {
  const norm = (engine || "").toLowerCase()
  if (norm.includes("postgres") || norm === "pg") {
    return <PostgresIcon className={className} />
  }
  if (norm.includes("mysql") || norm.includes("mariadb")) {
    return <MySQLIcon className={className} />
  }
  if (norm.includes("redis")) {
    return <RedisIcon className={className} />
  }
  if (norm.includes("sqlite")) {
    return <SQLiteIcon className={className} />
  }
  return <PostgresIcon className={className} />
}
