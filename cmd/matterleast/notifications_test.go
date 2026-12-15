package main

import (
	"strings"
	"testing"

	"github.com/ri0n/matterleast/internal/mattermost"
)

func TestStatusUser(t *testing.T) {
	id := strings.Repeat("a", 26)
	note := `{"emoji":"warning","text":"Отпуск"}`
	data := map[string]any{"id": id, "props": map[string]string{"customStatus": note}}
	for _, value := range []any{data, `{"id":"` + id + `","props":{"customStatus":""}}`} {
		user, ok := updatedUser(value)
		if !ok || user.ID != id || user.Props == nil {
			t.Fatalf("invalid user status event: %+v", user)
		}
		if _, obj := value.(map[string]any); obj && user.Props.CustomStatus != note {
			t.Fatal("lost custom status")
		}
	}
	for _, raw := range []any{nil, `{}`, `{"id":"invalid","props":{}}`} {
		if _, ok := updatedUser(raw); ok {
			t.Fatal("invalid update accepted")
		}
	}
	if _, ok := updatedUser(`{"id":"` + id + `","notify_props":{"desktop":"none"}}`); !ok {
		t.Fatal("notification preference update rejected")
	}
}

func TestIncomingAlert(t *testing.T) {
	me := strings.Repeat("m", 26)
	event := mattermost.Event{Name: "posted", Data: map[string]any{"mentions": `["` + me + `"]`,
		"followers": []any{"other", me}, "channel_type": "D", "sender_name": "@author"}}
	post := mattermost.Post{ID: strings.Repeat("p", 26), UserID: strings.Repeat("u", 26), ChannelID: strings.Repeat("c", 26), Message: "test\n message\u202e"}
	if alert := incoming(event, post, me); alert == nil || !alert.Direct || !alert.Mention || !alert.Followed || alert.Text != "test message" {
		t.Fatalf("unexpected notification: %+v", alert)
	}
	if incoming(event, post, post.UserID) != nil {
		t.Fatal("own message")
	}
	event.Name = "post_edited"
	if incoming(event, post, me) != nil {
		t.Fatal("edited message")
	}
	event.Name = "posted"
	post.Type = "system_added_to_channel"
	if incoming(event, post, me) != nil {
		t.Fatal("system message")
	}
	post.Type = ""
	post.Message = ""
	post.FileIDs = []string{strings.Repeat("f", 26)}
	if incoming(event, post, me).Text != "Вложение" {
		t.Fatal("missing attachment hint")
	}
	post.DeleteAt = 1
	if incoming(event, post, me) != nil {
		t.Fatal("deleted message")
	}
}

func TestChannelNotifications(t *testing.T) {
	profile := &mattermost.NotifyProperties{Desktop: "mention", Sound: "false"}
	for _, tt := range []struct {
		name    string
		profile *mattermost.NotifyProperties
		member  mattermost.NotifyProperties
		muted   bool
		mode    string
		silent  bool
	}{
		{"inherit profile", profile, mattermost.NotifyProperties{Desktop: "default"}, false, "mention", true},
		{"empty user defaults to mentions", &mattermost.NotifyProperties{}, mattermost.NotifyProperties{}, false, "mention", false},
		{"override", profile, mattermost.NotifyProperties{Desktop: "all", Sound: "true"}, false, "all", false},
		{"muted category", profile, mattermost.NotifyProperties{Desktop: "all"}, true, "none", true},
		{"muted chat", profile, mattermost.NotifyProperties{Desktop: "all", MarkUnread: "mention"}, false, "none", true},
		{"profile unavailable", nil, mattermost.NotifyProperties{Desktop: "all"}, false, "none", true},
		{"profile disabled", &mattermost.NotifyProperties{Desktop: "none"}, mattermost.NotifyProperties{}, false, "none", false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			mode, silent := channelNotifications(tt.profile, tt.member, tt.muted)
			if mode != tt.mode || silent != tt.silent {
				t.Fatalf("got %q, silent=%v", mode, silent)
			}
		})
	}
}
