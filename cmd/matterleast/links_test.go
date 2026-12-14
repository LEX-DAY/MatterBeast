package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ri0n/matterleast/internal/mattermost"
)

func TestResolveDirectLink(t *testing.T) {
	me, peer, channelID := strings.Repeat("m", 26), strings.Repeat("p", 26), strings.Repeat("c", 26)
	var requests []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests = append(requests, r.Method+" "+r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer sample-token" {
			t.Error("API request did not carry session token")
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/mm/api/v4/users/username/alex.d":
			json.NewEncoder(w).Encode(mattermost.User{ID: peer, Username: "alex.d"})
		case "/mm/api/v4/channels/direct":
			var body []string
			if json.NewDecoder(r.Body).Decode(&body) != nil || len(body) != 2 || body[0] != me || body[1] != peer {
				t.Error("direct channel request did not identify both users")
			}
			json.NewEncoder(w).Encode(mattermost.Channel{ID: channelID, Name: me + "__" + peer, Type: "D"})
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	client, err := mattermost.New(server.URL+"/mm", "sample-token")
	if err != nil {
		t.Fatal(err)
	}
	app := Desktop{}
	raw := "mattermost" + strings.TrimPrefix(server.URL, "http") + "/mm/team/messages/@alex.d"
	app.queueLink(raw)
	if _, err := app.ResolveLink(""); err == nil {
		t.Fatal("expected a signed-out request to remain pending")
	}
	app.session = &session{
		SessionInfo: SessionInfo{Key: "test", Server: client.Server(), User: mattermost.User{ID: me}},
		client:      client, ctx: context.Background(), profiles: make(map[string]mattermost.User),
	}
	got, err := app.ResolveLink("test")
	if err != nil || got == nil || got.Channel.ID != channelID || got.Channel.Title != "alex.d" {
		t.Fatalf("got %+v, err=%v", got, err)
	}
	if result, err := app.ResolveLink("test"); err != nil || result != nil {
		t.Fatalf("successful link stayed pending: %+v, %v", result, err)
	}
	app.queueLink("mattermost://different.example.org/mm/team/messages/@alex.d")
	if _, err := app.ResolveLink("test"); err == nil {
		t.Fatal("cross-origin link was accepted")
	}
	if len(requests) != 2 {
		t.Fatalf("unexpected API requests: %v", requests)
	}
}

func TestRenderMarkdownKeepsRemoteMarkupInert(t *testing.T) {
	got := renderMarkdown("**bold**\n\n<script>alert(1)</script>\n\n[x](javascript:alert%281%29)")
	if !strings.Contains(got, "<strong>bold</strong>") || strings.Contains(got, "<script") ||
		strings.Contains(got, "href=\"javascript:") {
		t.Fatalf("unexpected markdown output: %s", got)
	}
}
