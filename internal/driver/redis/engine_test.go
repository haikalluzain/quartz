package redis

import (
	"errors"
	"strings"
	"testing"

	goredis "github.com/redis/go-redis/v9"
)

func TestParseRedisDB(t *testing.T) {
	tests := []struct {
		input string
		want  int
	}{
		{"0", 0},
		{"db0", 0},
		{"db5", 5},
		{"12", 12},
		{"db15", 15},
		{"invalid", 0},
		{"", 0},
	}

	for _, tt := range tests {
		got := parseRedisDB(tt.input)
		if got != tt.want {
			t.Errorf("parseRedisDB(%q) = %d, want %d", tt.input, got, tt.want)
		}
	}
}

func TestParseRedisCommandLine(t *testing.T) {
	cmd := `SET "my key" 'hello world' EX 60`
	args := parseRedisCommandLine(cmd)

	if len(args) != 5 {
		t.Fatalf("expected 5 args, got %d: %v", len(args), args)
	}

	if args[0] != "SET" || args[1] != "my key" || args[2] != "hello world" || args[3] != "EX" || args[4] != "60" {
		t.Fatalf("unexpected parsed args: %v", args)
	}
}

func TestParseKeyspaceInfoLine(t *testing.T) {
	line := "db0:keys=8,expires=0,avg_ttl=0"
	if !strings.HasPrefix(line, "db") {
		t.Fatalf("expected prefix db")
	}
	parts := strings.SplitN(line, ":", 2)
	dbIndex := strings.TrimPrefix(parts[0], "db")
	if dbIndex != "0" {
		t.Fatalf("expected dbIndex '0', got %q", dbIndex)
	}
}

func TestParseRedisCommandLineWithEscapedQuotes(t *testing.T) {
	input := `SET "user:profile" "{\"name\":\"John \\\"The Boss\\\"\",\"active\":true}"`
	args := parseRedisCommandLine(input)
	if len(args) != 3 {
		t.Fatalf("expected 3 arguments, got %d: %v", len(args), args)
	}
	if args[0] != "SET" {
		t.Errorf("expected command 'SET', got %q", args[0])
	}
	if args[1] != "user:profile" {
		t.Errorf("expected key 'user:profile', got %q", args[1])
	}
	expectedJSON := `{"name":"John \"The Boss\"","active":true}`
	if args[2] != expectedJSON {
		t.Errorf("expected JSON payload %q, got %q", expectedJSON, args[2])
	}
}

func TestParseMultiLineRedisScript(t *testing.T) {
	script := "DEL key1\nDEL \"key 2\"\n# comment line\n-- sql comment\n\nDEL key3"
	batches := splitRedisScriptCommands(script)

	if len(batches) != 3 {
		t.Fatalf("expected 3 command batches, got %d", len(batches))
	}
	if batches[0][0] != "DEL" || batches[0][1] != "key1" {
		t.Errorf("unexpected batch 0: %v", batches[0])
	}
	if batches[1][0] != "DEL" || batches[1][1] != "key 2" {
		t.Errorf("unexpected batch 1: %v", batches[1])
	}
	if batches[2][0] != "DEL" || batches[2][1] != "key3" {
		t.Errorf("unexpected batch 2: %v", batches[2])
	}
}

func TestSplitRedisScriptCommands_MultiLineJSON(t *testing.T) {
	// A SET command containing a multi-line formatted JSON string with internal newlines,
	// brackets, and quoted properties must NOT be split into multiple commands.
	query := "SET \"POG#52be744a\" \"{\n  \\\"name\\\": \\\"XL SATU\\\",\n  \\\"onboardingParameters\\\": [\n    {\n      \\\"code\\\": \\\"xyz\\\"\n    }\n  ]\n}\""

	batches := splitRedisScriptCommands(query)
	if len(batches) != 1 {
		t.Fatalf("expected exactly 1 command batch, got %d: %v", len(batches), batches)
	}

	cmd := batches[0]
	if len(cmd) != 3 {
		t.Fatalf("expected 3 arguments (SET, key, json), got %d: %v", len(cmd), cmd)
	}
	if cmd[0] != "SET" {
		t.Errorf("expected command 'SET', got %q", cmd[0])
	}
	if cmd[1] != "POG#52be744a" {
		t.Errorf("expected key 'POG#52be744a', got %q", cmd[1])
	}
	expectedSubstring := `"onboardingParameters": [`
	if !strings.Contains(cmd[2], expectedSubstring) {
		t.Errorf("expected payload to contain %q, got %q", expectedSubstring, cmd[2])
	}
}

func TestRedisNilHandling(t *testing.T) {
	err := goredis.Nil
	if !errors.Is(err, goredis.Nil) {
		t.Fatalf("expected errors.Is to match goredis.Nil")
	}
	if err.Error() != "redis: nil" {
		t.Fatalf("expected error string 'redis: nil', got %q", err.Error())
	}
}

func TestBuildRedisTLSConfig(t *testing.T) {
	if cfg := buildRedisTLSConfig("redis.example.com", "disable"); cfg != nil {
		t.Fatalf("expected nil TLSConfig for disable mode, got %+v", cfg)
	}

	reqCfg := buildRedisTLSConfig("redis.example.com", "require")
	if reqCfg == nil || !reqCfg.InsecureSkipVerify || reqCfg.VerifyPeerCertificate != nil {
		t.Fatalf("expected InsecureSkipVerify=true without custom verifier for require mode, got %+v", reqCfg)
	}

	caCfg := buildRedisTLSConfig("redis.example.com", "verify-ca")
	if caCfg == nil || !caCfg.InsecureSkipVerify || caCfg.VerifyPeerCertificate == nil {
		t.Fatalf("expected VerifyPeerCertificate callback for verify-ca mode, got %+v", caCfg)
	}

	fullCfg := buildRedisTLSConfig("redis.example.com", "verify-full")
	if fullCfg == nil || fullCfg.InsecureSkipVerify || fullCfg.ServerName != "redis.example.com" {
		t.Fatalf("expected strict verification with ServerName for verify-full mode, got %+v", fullCfg)
	}
}




