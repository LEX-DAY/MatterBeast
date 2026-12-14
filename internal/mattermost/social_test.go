package mattermost

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestFindPeopleAndReactions(t *testing.T) {
	user, post := strings.Repeat("a", 26), strings.Repeat("p", 26)
	reaction := Reaction{UserID: user, PostID: post, Name: "+1"}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method + " " + r.URL.Path {
		case "POST /api/v4/users/search":
			var query struct{ Term string }
			if err := json.NewDecoder(r.Body).Decode(&query); err != nil {
				t.Error(err)
			}
			users := []User{{ID: user}}
			switch query.Term {
			case "Жуков":
			case "zhukov":
				users = append(users, User{ID: strings.Repeat("b", 26)})
			default:
				t.Errorf("unexpected query %s", query.Term)
			}
			json.NewEncoder(w).Encode(users)
		case "POST /api/v4/reactions":
			var body Reaction
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body != reaction {
				t.Error("wrong reaction")
			}
		case "DELETE /api/v4/users/" + user + "/posts/" + post + "/reactions/+1":
		case "GET /api/v4/users":
			if r.URL.Query().Get("in_channel") != post || r.URL.Query().Get("page") != "2" {
				t.Error("missing channel filter")
			}
			json.NewEncoder(w).Encode([]User{{ID: user}})
		default:
			t.Errorf("unexpected request %s", r.URL.Path)
		}
	}))
	defer server.Close()
	c, err := New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	users, err := c.FindPeople(ctx, "Жуков")
	if err != nil || len(users) != 2 {
		t.Fatalf("unexpected users %v %v", users, err)
	}
	if _, err := c.Participants(ctx, post, 2); err != nil {
		t.Fatal(err)
	}
	for _, add := range []bool{true, false} {
		if err := c.React(ctx, reaction, add); err != nil {
			t.Fatal(err)
		}
	}
	reaction.Name = "../bad"
	if c.React(ctx, reaction, false) == nil {
		t.Fatal("invalid emoji accepted")
	}
	if _, err := c.AttachmentPage(ctx, post, "../bad"); err == nil {
		t.Fatal("invalid cursor accepted")
	}
}
