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

func TestMessageCards(t *testing.T) {
	raw := `{"message":"","props":{"attachments":[{"pretext":"Issue **created**","title":"Incident",
		"title_link":"https://issues.example.org/1","text":"**Service** unavailable\n\n<script>unsafe()</script>",
		"fields":[{"title":"Priority","value":"High"},{"title":"Count","value":2}]}]}}`
	var post mattermost.Post
	if err := json.Unmarshal([]byte(raw), &post); err != nil {
		t.Fatal(err)
	}
	cards := attachmentCards(post)
	if len(cards) != 1 || cards[0].Title != "Incident" || cards[0].Link != "https://issues.example.org/1" {
		t.Fatalf("unexpected cards: %+v", cards)
	}
	for _, value := range []string{"<strong>created</strong>", "<strong>Service</strong>", "Priority", "High", "Count", "2"} {
		if !strings.Contains(cards[0].HTML, value) {
			t.Errorf("missing %q in %s", value, cards[0].HTML)
		}
	}
	if strings.Contains(cards[0].HTML, "<script") || previewText(post) == "" {
		t.Fatalf("unsafe or empty rendering: %+v", cards)
	}
}

func TestForwardChecksChannelAccessAndSendsOnlyPermalink(t *testing.T) {
	id := strings.Repeat("p", 26)
	source := strings.Repeat("s", 26)
	target := strings.Repeat("t", 26)
	team := strings.Repeat("m", 26)
	for _, kind := range []string{"O", "P", "D"} {
		t.Run(kind, func(t *testing.T) {
			var sent bool
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				response := json.NewEncoder(w)
				switch r.Method + " " + r.URL.Path {
				case "GET /mm/api/v4/posts/" + id:
					response.Encode(mattermost.Post{ID: id, ChannelID: source, Message: "original text"})
				case "GET /mm/api/v4/channels/" + source:
					response.Encode(mattermost.Channel{ID: source, TeamID: team, Type: kind})
				case "GET /mm/api/v4/channels/" + target:
					response.Encode(mattermost.Channel{ID: target, TeamID: team, Type: "O"})
				case "POST /mm/api/v4/posts":
					sent = true
					var body mattermost.Post
					if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
						t.Error(err)
					}
					expected := "http://" + r.Host + "/mm/team/pl/" + id + "\n\ncontext"
					if body.Message != expected || body.ChannelID != target || len(body.FileIDs) != 0 || body.RootID != "" {
						t.Errorf("wrong request: %+v", body)
					}
					response.Encode(mattermost.Post{ID: strings.Repeat("n", 26), Message: body.Message})
				default:
					t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
					http.NotFound(w, r)
				}
			}))
			defer server.Close()
			client, err := mattermost.New(server.URL+"/mm", "fixture")
			if err != nil {
				t.Fatal(err)
			}
			app := &Desktop{session: &session{SessionInfo: SessionInfo{Key: "test"}, client: client,
				ctx: context.Background(), teams: []mattermost.Team{{ID: team, Name: "team"}}}}
			if _, err := app.Forward("test", id, target, "context"); (err == nil) != (kind == "O") || sent != (kind == "O") {
				t.Fatalf("sent=%v, error=%v", sent, err)
			}
		})
	}
}
