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
	lines := strings.Split(script, "\n")
	var batches [][]string
	for _, l := range lines {
		l = strings.TrimSpace(l)
		if l == "" || strings.HasPrefix(l, "#") || strings.HasPrefix(l, "--") {
			continue
		}
		cmdArgs := parseRedisCommandLine(l)
		if len(cmdArgs) > 0 {
			batches = append(batches, cmdArgs)
		}
	}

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

func TestRedisNilHandling(t *testing.T) {
	err := goredis.Nil
	if !errors.Is(err, goredis.Nil) {
		t.Fatalf("expected errors.Is to match goredis.Nil")
	}
	if err.Error() != "redis: nil" {
		t.Fatalf("expected error string 'redis: nil', got %q", err.Error())
	}
}



