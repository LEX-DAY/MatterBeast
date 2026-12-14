package main

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"sync"
	"unicode"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type incomingAlert struct {
	Sender  string `json:"sender"`
	Text    string `json:"text"`
	Direct  bool   `json:"direct"`
	Mention bool   `json:"mention"`
}

func singleLine(text string, limit int) string {
	text = strings.Join(strings.Fields(text), " ")
	out := make([]rune, 0, limit)
	for _, r := range text {
		if unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) {
			continue
		}
		if len(out) == limit {
			return string(out) + "…"
		}
		out = append(out, r)
	}
	return string(out)
}

func previewText(post mattermost.Post) string {
	if text := singleLine(post.Message, 180); text != "" {
		return text
	}
	if len(post.FileIDs) > 0 || len(post.Metadata.Files) > 0 {
		return "Вложение"
	}
	return ""
}

func incoming(event mattermost.Event, post mattermost.Post, me string) *incomingAlert {
	if event.Name != "posted" || post.UserID == me || post.DeleteAt != 0 || strings.HasPrefix(post.Type, "system_") ||
		!mattermost.ValidID(post.ID) || !mattermost.ValidID(post.ChannelID) || !mattermost.ValidID(post.UserID) {
		return nil
	}
	sender, _ := event.Data["sender_name"].(string)
	kind, _ := event.Data["channel_type"].(string)
	var mentions []string
	switch value := event.Data["mentions"].(type) {
	case string:
		if json.Unmarshal([]byte(value), &mentions) != nil {
			mentions = nil
		}
	case []any:
		for _, id := range value {
			if id == me {
				mentions = []string{me}
				break
			}
		}
	}
	return &incomingAlert{singleLine(sender, 64), previewText(post), kind == "D" || kind == "G", slices.Contains(mentions, me)}
}

type notificationService struct {
	mu   sync.Mutex
	send notifyFunc
}

type notifyFunc func(runtime.NotificationOptions, bool) error

func (d *Desktop) Notify(key, title, body string, audible bool) (string, error) {
	if _, err := d.current(key); err != nil {
		return "", err
	}
	n := &d.alerts
	n.mu.Lock()
	defer n.mu.Unlock()
	if n.send == nil {
		send, err := initNotifications(d.ctx, func(id string) {
			runtime.EventsEmit(d.ctx, "desktop:notification", id)
		})
		if err != nil {
			return "", errors.New("Уведомления недоступны. Проверьте разрешения системы")
		}
		n.send = send
	}
	if _, err := d.current(key); err != nil {
		return "", err
	}
	id := rand.Text()
	opts := runtime.NotificationOptions{ID: id, Title: singleLine(title, 80), Body: singleLine(body, 210)}
	if err := n.send(opts, audible); err != nil {
		return "", errors.New("Система не приняла уведомление")
	}
	return id, nil
}

func (d *Desktop) Activate(key string) error {
	if _, err := d.current(key); err != nil {
		return err
	}
	showWindow(d.ctx)
	return nil
}
