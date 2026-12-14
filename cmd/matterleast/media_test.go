package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ri0n/matterleast/internal/mattermost"
)

func TestClipboardImageUsesTargetChannelAndRejectsOtherData(t *testing.T) {
	var picture bytes.Buffer
	if err := png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	channel, fileID := strings.Repeat("c", 26), strings.Repeat("f", 26)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/v4/files" || r.FormValue("channel_id") != channel {
			t.Errorf("clipboard image was not uploaded to the requested channel")
		}
		file, info, err := r.FormFile("files")
		if err != nil {
			t.Error(err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		defer file.Close()
		if contents, err := io.ReadAll(file); err != nil ||
			(info.Filename != "clipboard.png" && info.Filename != "cropped.png") || !bytes.Equal(contents, picture.Bytes()) {
			t.Errorf("unexpected attachment filename or bytes")
		}
		json.NewEncoder(w).Encode(map[string]any{
			"file_infos": []mattermost.File{{ID: fileID, Name: info.Filename}},
		})
	}))
	defer server.Close()
	client, err := mattermost.New(server.URL, "fixture")
	if err != nil {
		t.Fatal(err)
	}
	app := Desktop{session: &session{SessionInfo: SessionInfo{Key: "session"}, client: client, ctx: context.Background()}}
	if _, err := app.UploadClipboardImage("session", channel, base64.StdEncoding.EncodeToString([]byte("<svg/>"))); err == nil {
		t.Fatal("clipboard SVG was accepted")
	}
	result, err := app.UploadClipboardImage("session", channel, base64.StdEncoding.EncodeToString(picture.Bytes()))
	if err != nil || result.ID != fileID {
		t.Fatalf("unexpected upload result: %+v, %v", result, err)
	}
	if _, err := app.UploadDraftFile("session", channel, "../cropped.png", ""); err == nil {
		t.Fatal("a path was accepted as an attachment name")
	}
	result, err = app.UploadDraftFile("session", channel, "cropped.png", base64.StdEncoding.EncodeToString(picture.Bytes()))
	if err != nil || result.ID != fileID || result.Name != "cropped.png" {
		t.Fatalf("unexpected draft attachment result: %+v, %v", result, err)
	}
}
