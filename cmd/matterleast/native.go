package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type mediaHandler struct{ desktop *Desktop }

func (a mediaHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	resource, path, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
	key, id, found := strings.Cut(path, "/")
	if r.Method != http.MethodGet || !found || key == "" || !mattermost.ValidID(id) {
		http.NotFound(w, r)
		return
	}
	s, err := a.desktop.current(key)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	var data []byte
	var kind string
	switch resource {
	case "avatar":
		data, kind, err = s.client.Avatar(r.Context(), id)
	case "emoji":
		data, kind, err = s.client.EmojiImage(r.Context(), id)
	case "preview":
		data, kind, err = s.client.FilePreview(r.Context(), id)
	case "image", "thumbnail":
		data, kind, err = s.client.FileImage(r.Context(), id, resource == "thumbnail")
	default:
		http.NotFound(w, r)
		return
	}
	if err != nil || s.ctx.Err() != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", kind)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.Write(data)
}

func (d *Desktop) Save(key, id string) (bool, error) {
	s, err := d.current(key)
	if err != nil {
		return false, err
	}
	info, err := s.client.FileInfo(s.ctx, id)
	if err != nil {
		return false, err
	}
	filename := filepath.Base(info.Name)
	if !filepath.IsLocal(filename) || strings.ContainsAny(filename, ":*?\"<>|") {
		filename = "Вложение"
	}
	path, err := runtime.SaveFileDialog(d.ctx, runtime.SaveDialogOptions{
		Title: "Сохранить вложение", DefaultFilename: filename,
	})
	if err != nil {
		return false, errors.New("Не удалось открыть окно сохранения")
	}
	if path == "" {
		return false, nil
	}
	temp, err := os.CreateTemp(filepath.Dir(path), ".matterleast-download-*")
	if err != nil {
		return false, errors.New("Не удалось создать файл в выбранной папке")
	}
	defer os.Remove(temp.Name())
	err = s.client.Download(s.ctx, id, temp)
	closeErr := temp.Close()
	if err != nil {
		return false, err
	}
	if closeErr != nil || os.Rename(temp.Name(), path) != nil {
		return false, errors.New("Не удалось сохранить файл")
	}
	return true, nil
}

type change struct {
	Kind    string         `json:"kind"`
	Channel string         `json:"channel"`
	ID      string         `json:"id"`
	Root    string         `json:"root"`
	At      int64          `json:"at"`
	User    string         `json:"user"`
	Alert   *incomingAlert `json:"alert,omitempty"`
	Status  string         `json:"status"`
}

func updatedUser(value any) (mattermost.User, bool) {
	var user mattermost.User
	var raw []byte
	switch data := value.(type) {
	case string:
		raw = []byte(data)
	case map[string]any:
		var err error
		raw, err = json.Marshal(data)
		if err != nil {
			return user, false
		}
	default:
		return user, false
	}
	if json.Unmarshal(raw, &user) != nil || !mattermost.ValidID(user.ID) {
		return user, false
	}
	return user, true
}

func (d *Desktop) publish(key string, event mattermost.Event) {
	delta := change{Kind: event.Name, Channel: event.Scope.ChannelID}
	switch event.Name {
	case "posted", "post_edited", "post_deleted":
		raw, _ := event.Data["post"].(string)
		var post mattermost.Post
		if json.Unmarshal([]byte(raw), &post) == nil {
			delta.ID, delta.Root, delta.At = post.ID, post.RootID, post.CreateAt
			delta.Channel = post.ChannelID
			if event.Name == "posted" {
				if s, err := d.current(key); err == nil {
					delta.Alert = incoming(event, post, s.User.ID)
				}
			}
		}
	case "reaction_added", "reaction_removed":
		raw, _ := event.Data["reaction"].(string)
		var r mattermost.Reaction
		if json.Unmarshal([]byte(raw), &r) != nil || !mattermost.ValidID(r.PostID) {
			return
		}
		delta.ID = r.PostID
	case "post_acknowledgement_added", "post_acknowledgement_removed":
		raw, _ := event.Data["acknowledgement"].(string)
		var ack mattermost.Acknowledgement
		if json.Unmarshal([]byte(raw), &ack) != nil || !mattermost.ValidID(ack.PostID) || !mattermost.ValidID(ack.UserID) {
			return
		}
		delta.ID, delta.User = ack.PostID, ack.UserID
	case "user_updated":
		user, ok := updatedUser(event.Data["user"])
		if !ok {
			return
		}
		s, err := d.current(key)
		if err != nil {
			return
		}
		delta.User = user.ID
		if user.ID == s.User.ID {
			s.notifyMu.Lock()
			s.notifyUntil = time.Time{}
			s.notifyMu.Unlock()
		}
		if user.Props == nil {
			if user.ID != s.User.ID {
				return
			}
			delta.Kind = "notification_profile_updated"
			break
		}
		delta.Status = user.Props.CustomStatus
		s.mu.Lock()
		if existing, ok := s.profiles[user.ID]; ok {
			existing.Props = user.Props
			s.profiles[user.ID] = existing
		}
		s.mu.Unlock()
	case "status_change":
		delta.User, _ = event.Data["user_id"].(string)
		delta.Status, _ = event.Data["status"].(string)
		if !mattermost.ValidID(delta.User) || !mattermost.ValidStatus(delta.Status) {
			return
		}
	case "channel_viewed", "post_unread", "channel_member_updated":
		if delta.Channel == "" {
			delta.Channel, _ = event.Data["channel_id"].(string)
		}
	case "channel_updated", "channel_created", "channel_deleted", "direct_added", "group_added",
		"user_added", "user_removed", "sidebar_category_updated":
	case "custom_com.mattermost.calls_call_start", "custom_com.mattermost.calls_call_end":
		if !mattermost.ValidID(delta.Channel) {
			return
		}
	default:
		return
	}
	runtime.EventsEmit(d.ctx, "desktop:change", key, delta)
}
