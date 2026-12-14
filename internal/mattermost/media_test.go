package mattermost

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSearchMediaUsesServerFilterAndResultOrder(t *testing.T) {
	first, second, unrelated := strings.Repeat("a", 26), strings.Repeat("b", 26), strings.Repeat("c", 26)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/v4/files/search" || r.Header.Get("Authorization") != "Bearer fixture" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		var query struct {
			Terms string `json:"terms"`
			Page  int    `json:"page"`
		}
		if err := json.NewDecoder(r.Body).Decode(&query); err != nil || query.Terms != "in:design ext:gif" || query.Page != 2 {
			t.Errorf("unexpected search query: %+v, %v", query, err)
		}
		json.NewEncoder(w).Encode(map[string]any{
			"order": []string{second, unrelated, first},
			"file_infos": map[string]File{
				first:     {ID: first, Name: "first.gif", Extension: "gif", MimeType: "image/gif"},
				second:    {ID: second, Name: "second.gif", Extension: "gif"},
				unrelated: {ID: unrelated, Name: "wrong.webp", Extension: "webp", MimeType: "image/webp"},
			},
		})
	}))
	defer server.Close()
	client, err := New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	result, err := client.SearchMedia(context.Background(), "", "gif", "in:design", 2)
	if err != nil || len(result) != 2 || result[0].ID != second || result[1].ID != first {
		t.Fatalf("unexpected media search results: %+v, %v", result, err)
	}
}

func TestEmojiDiscoveryAndSearch(t *testing.T) {
	id := strings.Repeat("e", 26)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v4/emoji":
			if r.Method != http.MethodGet || r.URL.Query().Get("page") != "2" || r.URL.Query().Get("per_page") != "60" {
				t.Error("custom emoji catalog did not request the chosen page")
			}
		case "/api/v4/emoji/search":
			var body map[string]string
			if r.Method != http.MethodPost || json.NewDecoder(r.Body).Decode(&body) != nil || body["term"] != "party" {
				t.Errorf("unexpected custom emoji search: %v", body)
			}
		default:
			t.Errorf("unexpected emoji path %s", r.URL.Path)
		}
		json.NewEncoder(w).Encode([]Emoji{{ID: id, Name: "party_parrot"}, {ID: id, Name: "bad:name"}})
	}))
	defer server.Close()
	client, err := New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	for _, term := range []string{"", ":party:"} {
		result, err := client.Emojis(context.Background(), term, 2)
		if err != nil || len(result) != 1 || result[0].Name != "party_parrot" {
			t.Fatalf("unexpected custom emoji results: %+v, %v", result, err)
		}
	}
}

func TestGIFThumbnailFallsBackToAStaticFrame(t *testing.T) {
	const encoded = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
	image, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/thumbnail") {
			http.NotFound(w, r)
			return
		}
		w.Write(image)
	}))
	defer server.Close()
	client, err := New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	id := strings.Repeat("f", 26)
	for _, thumbnail := range []bool{false, true} {
		body, kind, err := client.FileImage(context.Background(), id, thumbnail)
		want := "image/gif"
		if thumbnail {
			want = "image/png"
		}
		if err != nil || kind != want || http.DetectContentType(body) != want {
			t.Fatalf("invalid GIF image for thumbnail=%v: %s (%v)", thumbnail, kind, err)
		}
	}
}
