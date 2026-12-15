package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ri0n/matterleast/internal/update"
)

func TestInstallVerifiedUpdate(t *testing.T) {
	const payload = "verified installer bytes"
	checksum := fmt.Sprintf("%x", sha256.Sum256([]byte(payload)))
	errLaunch := errors.New("launch failed")
	for _, tt := range []struct {
		name        string
		payload     string
		launchErr   error
		wantLaunch  bool
		wantSuccess bool
	}{
		{"verified package launches", payload, nil, true, true},
		{"invalid checksum never launches", "different bytes", nil, false, false},
		{"failed launch removes package", payload, errLaunch, true, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			called := false
			err := installVerifiedUpdate(dir, func(dst io.Writer) error {
				return update.CopyPackage(dst, strings.NewReader(tt.payload), checksum)
			}, func(path string) error {
				called = true
				body, err := os.ReadFile(path)
				if err != nil || string(body) != payload || filepath.Ext(path) != ".exe" || filepath.Dir(path) != dir {
					t.Fatalf("unexpected staged package: %q, %v", body, err)
				}
				return tt.launchErr
			})
			if (err == nil) != tt.wantSuccess || called != tt.wantLaunch {
				t.Fatalf("launch called = %v, error = %v", called, err)
			}
			entries, err := os.ReadDir(dir)
			if err != nil || (len(entries) == 1) != tt.wantSuccess {
				t.Fatalf("unexpected cache after attempted update: %v, %v", entries, err)
			}
		})
	}
}
