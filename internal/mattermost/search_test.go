package mattermost

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSearchChatScopesRequestAndResults(t *testing.T) {
	channel, other := strings.Repeat("c", 26), strings.Repeat("d", 26)
	target, foreign := strings.Repeat("a", 26), strings.Repeat("b", 26)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var query struct {
			Terms string `json:"terms"`
		}
		if r.Method != http.MethodPost || r.URL.Path != "/api/v4/posts/search" ||
			json.NewDecoder(r.Body).Decode(&query) != nil || query.Terms != "in:"+channel+" пример" {
			t.Errorf("unexpected request %s %s with terms %q", r.Method, r.URL.Path, query.Terms)
		}
		json.NewEncoder(w).Encode(PostList{
			Order: []string{foreign, target},
			Posts: map[string]Post{
				target:  {ID: target, ChannelID: channel, Message: "пример"},
				foreign: {ID: foreign, ChannelID: other, Message: "пример"},
			},
		})
	}))
	defer server.Close()
	client, err := New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	found, err := client.SearchChat(context.Background(), channel, "", " пример ")
	if err != nil || len(found) != 1 || found[0].ID != target {
		t.Fatalf("unexpected search results: %+v, %v", found, err)
	}
	if _, err := client.SearchChat(context.Background(), channel, "", "пример in:other"); err == nil {
		t.Fatal("foreign channel filter was accepted")
	}
}
