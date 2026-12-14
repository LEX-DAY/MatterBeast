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

func TestEditPostAttachments(t *testing.T) {
	postID, original, replacement := strings.Repeat("p", 26), strings.Repeat("a", 26), strings.Repeat("b", 26)
	for _, tt := range []struct {
		name    string
		text    string
		send    []string
		reply   []string
		wantErr bool
	}{
		{name: "text only preserves attachments", text: "caption", reply: []string{original}},
		{name: "replace attachment without text", send: []string{replacement}, reply: []string{replacement}},
		{name: "remove last attachment", text: "caption", send: []string{}, reply: []string{}},
		{name: "replace and keep attachment", send: []string{original, replacement}, reply: []string{replacement, original}},
		{name: "server discarded replacement", text: "caption", send: []string{replacement}, wantErr: true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != http.MethodPut || r.URL.Path != "/api/v4/posts/"+postID+"/patch" {
					t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
				}
				var patch struct {
					Message string    `json:"message"`
					Files   *[]string `json:"file_ids"`
				}
				if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
					t.Errorf("decode patch: %v", err)
				}
				if patch.Message != tt.text || (patch.Files == nil) != (tt.send == nil) ||
					(patch.Files != nil && !slices.Equal(*patch.Files, tt.send)) {
					t.Errorf("unexpected patch: %+v", patch)
				}
				if err := json.NewEncoder(w).Encode(Post{ID: postID, Message: tt.text, FileIDs: tt.reply}); err != nil {
					t.Errorf("write response: %v", err)
				}
			}))
			defer server.Close()
			client, err := New(server.URL, "fixture")
			if err != nil {
				t.Fatal(err)
			}
			post, err := client.Edit(context.Background(), postID, tt.text, tt.send)
			if (err != nil) != tt.wantErr || post.ID != postID || !slices.Equal(post.FileIDs, tt.reply) {
				t.Fatalf("got post %+v, error %v", post, err)
			}
		})
	}
}
