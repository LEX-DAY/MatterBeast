package mattermost

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestViewChannelKeepsCollapsedThreadsIndependent(t *testing.T) {
	id := strings.Repeat("c", 26)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var data struct {
			Channel string `json:"channel_id"`
			Threads bool   `json:"collapsed_threads_supported"`
		}
		if err := json.NewDecoder(r.Body).Decode(&data); err != nil {
			t.Error(err)
		}
		if r.Method != http.MethodPost || r.URL.Path != "/api/v4/channels/members/me/view" || data.Channel != id || !data.Threads {
			t.Errorf("unexpected channel view request: %s %s %+v", r.Method, r.URL.Path, data)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	client, err := New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	if err := client.View(context.Background(), id); err != nil {
		t.Fatal(err)
	}
}

func TestServerAddress(t *testing.T) {
	for _, input := range []string{"chat.example.org:443/base/", "https://CHAT.example.org/base", " chat.example.org/base "} {
		c, err := New(input, "")
		if err != nil || c.Server() != "https://chat.example.org/base" {
			t.Errorf("failed to normalize %q: %v", input, err)
		}
	}
	for _, input := range []string{"", "//example.org", "http://example.org", "ftp://example.org", "user@example.org", "example.org:0", "example.org:65536", "example.org/../api", "example.org?bad", "ex ample.org"} {
		if _, err := New(input, ""); err == nil {
			t.Errorf("accepted %q", input)
		}
	}
}

func TestCredentialsNeverFollowRedirect(t *testing.T) {
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("client must not follow redirects")
		w.WriteHeader(200)
	}))
	defer other.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test" {
			t.Error("missing session authorization")
		}
		http.Redirect(w, r, other.URL, http.StatusTemporaryRedirect)
	}))
	defer server.Close()
	client, err := New(server.URL, "test")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := client.Me(context.Background()); !errors.Is(err, StatusError(http.StatusTemporaryRedirect)) {
		t.Fatalf("expected redirect status error, got %v", err)
	}
}
