package domain


type EngineType string

const (
	EnginePostgres EngineType = "postgres"
	EngineMySQL    EngineType = "mysql"
	EngineRedis    EngineType = "redis"
	EngineSQLite   EngineType = "sqlite"
)

type SSLMode string

const (
	SSLModeDisable    SSLMode = "disable"
	SSLModeRequire    SSLMode = "require"
	SSLModeVerifyCA   SSLMode = "verify-ca"
	SSLModeVerifyFull SSLMode = "verify-full"
)

type ConnectionConfig struct {
	ID           string            `json:"id"`
	Name         string            `json:"name"`
	Engine       EngineType        `json:"engine"`
	Host         string            `json:"host"`
	Port         int               `json:"port"`
	Database     string            `json:"database"`
	User         string            `json:"user"`
	Password     string            `json:"password,omitempty"`
	SSLMode      SSLMode           `json:"sslMode"`
	SavePassword bool              `json:"savePassword"`
	Options      map[string]string `json:"options,omitempty"`
	CreatedAt    string            `json:"createdAt,omitempty"`
	UpdatedAt    string            `json:"updatedAt,omitempty"`
}

type TestConnectionResult struct {
	Success    bool    `json:"success"`
	Message    string  `json:"message"`
	LatencyMs  float64 `json:"latencyMs"`
	ServerInfo string  `json:"serverInfo,omitempty"`
	Version    string  `json:"version,omitempty"`
}
