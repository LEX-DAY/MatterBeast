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

func TestPeerViewUsesOnlyShareableDirectChatState(t *testing.T) {
	me, peer, channelID := strings.Repeat("a", 26), strings.Repeat("b", 26), strings.Repeat("c", 26)
	for _, tt := range []struct {
		name        string
		chatType    string
		memberCode  int
		viewedAt    int64
		readThrough int64
	}{
		{"visible recipient view", "D", http.StatusOK, 123456789, 0},
		{"hidden recipient view", "D", http.StatusOK, 0, 0},
		{"hidden time with matching counts", "D", http.StatusOK, 0, 2345},
		{"recipient view forbidden", "D", http.StatusForbidden, 0, 0},
		{"groups do not query recipient view", "G", 0, 0, 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/api/v4/channels/" + channelID:
					json.NewEncoder(w).Encode(mattermost.Channel{ID: channelID, Type: tt.chatType, Name: me + "__" + peer,
						TotalCount: 19, TotalRoots: 11, LastPostAt: 2345})
				case "/api/v4/channels/" + channelID + "/members/" + peer:
					if tt.memberCode == 0 {
						t.Error("queried another user's view in a group chat")
						return
					}
					w.WriteHeader(tt.memberCode)
					if tt.readThrough != 0 {
						json.NewEncoder(w).Encode(map[string]any{"channel_id": channelID, "user_id": peer, "msg_count_root": 11})
						return
					}
					json.NewEncoder(w).Encode(mattermost.Membership{ID: channelID, UserID: peer, LastViewedAt: tt.viewedAt})
				default:
					t.Errorf("unexpected request %s", r.URL.Path)
					w.WriteHeader(http.StatusNotFound)
				}
			}))
			defer server.Close()
			client, err := mattermost.New(server.URL, "fixture")
			if err != nil {
				t.Fatal(err)
			}
			app := Desktop{session: &session{SessionInfo: SessionInfo{Key: "fixture", User: mattermost.User{ID: me}},
				ctx: context.Background(), client: client}}
			state, err := app.PeerReadState("fixture", channelID)
			if err != nil || state != (PeerReadState{ViewedAt: tt.viewedAt, ReadThrough: tt.readThrough}) {
				t.Fatalf("unexpected peer view: %v, %v", state, err)
			}
		})
	}
}

func TestReadProgressWithHiddenViewTime(t *testing.T) {
	chat := mattermost.Channel{TotalCount: 20, TotalRoots: 15, LastPostAt: 12345}
	for _, tt := range []struct {
		name   string
		member mattermost.Membership
		want   PeerReadState
	}{
		{"roots caught up", mattermost.Membership{ReadRoots: 15, ReadCount: 18}, PeerReadState{ReadThrough: 12345}},
		{"partial", mattermost.Membership{ReadRoots: 14}, PeerReadState{}},
		{"conflicting newer snapshot", mattermost.Membership{ReadRoots: 16}, PeerReadState{}},
		{"hidden counters", mattermost.Membership{}, PeerReadState{}},
		{"real view", mattermost.Membership{LastViewedAt: 12346, ReadRoots: 15}, PeerReadState{ViewedAt: 12346}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := peerProgress(chat, tt.member); got != tt.want {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
		})
	}
	chat.TotalRoots = 0
	if got := peerProgress(chat, mattermost.Membership{ReadCount: 20}); got.ReadThrough != chat.LastPostAt {
		t.Fatal("missing legacy counter fallback")
	}
	chat.TotalCount = 0
	if got := peerProgress(chat, mattermost.Membership{}); got.ReadThrough != 0 {
		t.Fatal("two missing counters must not imply a read")
	}
}

func TestConversationBadgeUsesRootOrMentionCount(t *testing.T) {
	s := &session{}
	chat := mattermost.Channel{ID: "test", Type: "P", LastRootAt: 50, LastPostAt: 80, TotalRoots: 20, TotalCount: 30}
	member := mattermost.Membership{ReadCount: 19, ReadRoots: 18, MentionCount: 1}
	if row := s.conversation(chat, map[string]mattermost.Membership{chat.ID: member}, nil); row.ReadAt != 50 || row.At != 80 {
		t.Fatalf("read watermark must use root activity while sort time uses all posts: %+v", row)
	}
	unread := func() int {
		return s.conversation(chat, map[string]mattermost.Membership{chat.ID: member}, nil).Unread
	}
	if unread() != 2 {
		t.Fatal("included collapsed thread replies")
	}
	member.Notify.MarkUnread = "mention"
	if unread() != 1 {
		t.Fatal("did not respect mention-only setting")
	}
	rootMentions := 0
	member.RootMentions = &rootMentions
	if unread() != 0 {
		t.Fatal("included mentions in collapsed replies")
	}
	member.RootMentions = nil
	member.MentionCount = -1
	if unread() != 0 {
		t.Fatal("negative badge")
	}
}
