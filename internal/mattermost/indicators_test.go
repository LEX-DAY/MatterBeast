package mattermost

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestStatusesAndReceiptRequests(t *testing.T) {
	user, peer, channel, postID := strings.Repeat("u", 26), strings.Repeat("p", 26), strings.Repeat("c", 26), strings.Repeat("m", 26)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "POST /api/v4/users/status/ids":
			var ids []string
			if err := json.NewDecoder(r.Body).Decode(&ids); err != nil || !slices.Equal(ids, []string{user, peer}) {
				t.Errorf("unexpected status request %v, %v", ids, err)
			}
			json.NewEncoder(w).Encode([]UserStatus{{ID: user, Status: "online"}, {ID: peer, Status: "away"}})
		case "GET /api/v4/config/client":
			if r.URL.Query().Get("format") != "old" {
				t.Error("missing client config format")
			}
			json.NewEncoder(w).Encode(map[string]string{"PostPriority": "true", "PostAcknowledgements": "true"})
		case "POST /api/v4/posts":
			var post Post
			if err := json.NewDecoder(r.Body).Decode(&post); err != nil || post.ChannelID != channel ||
				post.RootID != "" || !post.Metadata.Priority.RequestedAck || !strings.Contains(post.Message, "```go\n") {
				t.Errorf("unexpected requested acknowledgement post: %+v, %v", post, err)
			}
			post.ID = postID
			json.NewEncoder(w).Encode(post)
		case "POST /api/v4/users/" + user + "/posts/" + postID + "/ack":
			w.WriteHeader(http.StatusCreated)
		default:
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()
	client, err := New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if _, err := client.Statuses(ctx, []string{"../invalid"}); err == nil {
		t.Fatal("an invalid status user ID was accepted")
	}
	if statuses, err := client.Statuses(ctx, []string{user, peer}); err != nil ||
		!slices.Equal(statuses, []UserStatus{{ID: user, Status: "online"}, {ID: peer, Status: "away"}}) {
		t.Fatalf("unexpected statuses: %+v, %v", statuses, err)
	}
	if supported, err := client.SupportsAcknowledgements(ctx); err != nil || !supported {
		t.Fatalf("unexpected receipt availability: %v, %v", supported, err)
	}
	post, err := client.SendWithReceipt(ctx, channel, "```go\nfunc main() {}\n```", nil)
	if err != nil || post.ID != postID || !post.Metadata.Priority.RequestedAck {
		t.Fatalf("unexpected created post: %+v, %v", post, err)
	}
	if err := client.Acknowledge(ctx, post.ID, user); err != nil {
		t.Fatal(err)
	}
}
