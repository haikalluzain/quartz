package redis

import (
	"strings"
	"testing"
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

