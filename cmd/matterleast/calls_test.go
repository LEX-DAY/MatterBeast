package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ri0n/matterleast/internal/mattermost"
)

func TestCallsStateAndBrowserDestination(t *testing.T) {
	channelID := strings.Repeat("c", 26)
	postID := strings.Repeat("p", 26)
	callID := strings.Repeat("r", 26)
	team := mattermost.Team{ID: strings.Repeat("t", 26), Name: "team"}
	for _, tt := range []struct {
		name, kind, expected string
		active, found        bool
	}{
		{"active DM", "D", "/_redirect/pl/" + postID, true, true},
		{"idle DM", "D", "/team/channels/conversation", false, true},
		{"idle group", "G", "/team/channels/conversation", false, true},
		{"active channel", "P", "/team/pl/" + postID, true, true},
		{"plugin missing", "O", "/team/channels/conversation", false, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != http.MethodGet || r.Header.Get("Authorization") != "Bearer fixture" {
					t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
				}
				switch r.URL.Path {
				case "/mm/api/v4/channels/" + channelID:
					channel := mattermost.Channel{ID: channelID, Type: tt.kind, Name: "conversation"}
					if tt.kind == "O" || tt.kind == "P" {
						channel.TeamID = team.ID
					}
					json.NewEncoder(w).Encode(channel)
				case "/mm/plugins/com.mattermost.calls/" + channelID:
					if !tt.found {
						http.NotFound(w, r)
					} else if tt.active {
						fmt.Fprintf(w, `{"channel_id":%q,"enabled":true,"call":{"id":%q,"post_id":%q}}`, channelID, callID, postID)
					} else {
						fmt.Fprintf(w, `{"channel_id":%q,"enabled":false}`, channelID)
					}
				case "/mm/plugins/com.mattermost.calls/config":
					fmt.Fprint(w, `{"AllowScreenSharing":true,"EnableVideo":false}`)
				default:
					t.Errorf("unexpected endpoint %s", r.URL.Path)
					http.NotFound(w, r)
				}
			}))
			defer server.Close()
			client, err := mattermost.New(server.URL+"/mm", "fixture")
			if err != nil {
				t.Fatal(err)
			}
			s := &session{SessionInfo: SessionInfo{Key: "test"}, client: client, ctx: context.Background(), teams: []mattermost.Team{team}}
			app := &Desktop{session: s}
			status, err := app.CallStatus("test", channelID, true)
			if (err == nil) != tt.found || status.Active != tt.active {
				t.Fatalf("unexpected status %+v: %v", status, err)
			}
			if tt.found && (status.Screen == nil || !*status.Screen || status.Video == nil || *status.Video) {
				t.Fatalf("server capabilities lost: %+v", status)
			}
			link, err := s.callURL(channelID)
			if err != nil || link != server.URL+"/mm"+tt.expected {
				t.Fatalf("unexpected browser destination %q: %v", link, err)
			}
			if _, err := s.callURL("../config"); err == nil {
				t.Error("invalid channel ID accepted")
			}
		})
	}
}

func TestCallPostState(t *testing.T) {
	for _, tt := range []struct {
		props  string
		active bool
	}{
		{`{}`, true},
		{`{"end_at":0}`, true},
		{`{"end_at":123456789}`, false},
		{`{"end_at":"unknown"}`, false},
	} {
		var post mattermost.Post
		err := json.Unmarshal([]byte(`{"type":"custom_calls","props":`+tt.props+`}`), &post)
		if err != nil || post.CallInProgress() != tt.active {
			t.Errorf("wrong call post state for %s: %v", tt.props, err)
		}
	}
}
