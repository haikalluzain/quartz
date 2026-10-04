import {
  SchemaInfo,
  TableInfo,
  DatabaseInfo,
  ConnectionConfig as DomainConnectionConfig,
  EngineType as DomainEngineType,
  SSLMode as DomainSSLMode,
} from '../../bindings/quartz/internal/domain/models';

export { DomainEngineType as EngineType, DomainSSLMode as SSLMode };

export interface ConnectedDataSource {
  id: string;
  config: DomainConnectionConfig;
  databases: DatabaseInfo[];
  schemasByDb: Record<string, SchemaInfo[]>;
  tablesByDbAndSchema: Record<string, Record<string, TableInfo[]>>;
  latencyMs?: number;
  serverVersion?: string;
  isExpanded?: boolean;
  status?: 'connected' | 'error' | 'reconnecting' | 'inactive';
  error?: string;
}

export type ConnectionConfig = DomainConnectionConfig;

export interface QueryHistoryItem {
  id: string;
  sql: string;
  timestamp: string;
  durationMs: number;
  rowCount: number;
  success: boolean;
  error?: string;
}
