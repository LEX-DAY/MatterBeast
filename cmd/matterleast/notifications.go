package main

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type incomingAlert struct {
	Sender   string `json:"sender"`
	Text     string `json:"text"`
	Direct   bool   `json:"direct"`
	Mention  bool   `json:"mention"`
	Followed bool   `json:"followed"`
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
	for _, attachment := range post.Props.Attachments {
		for _, value := range []string{attachment.Pretext, attachment.Title, attachment.Text, attachment.Fallback} {
			if text := singleLine(value, 180); text != "" {
				return text
			}
		}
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
	return &incomingAlert{singleLine(sender, 64), previewText(post), kind == "D" || kind == "G",
		eventIncludesUser(event.Data["mentions"], me), eventIncludesUser(event.Data["followers"], me)}
}

func eventIncludesUser(value any, me string) bool {
	switch value := value.(type) {
	case string:
		var ids []string
		return json.Unmarshal([]byte(value), &ids) == nil && slices.Contains(ids, me)
	case []any:
		return slices.ContainsFunc(value, func(id any) bool { return id == me })
	}
	return false
}

func (s *session) notificationProfile() *mattermost.NotifyProperties {
	s.notifyMu.Lock()
	defer s.notifyMu.Unlock()
	if time.Now().Before(s.notifyUntil) {
		return s.notifyProfile
	}
	user, err := s.client.Me(s.ctx)
	s.notifyUntil = time.Now().Add(30 * time.Second)
	s.notifyProfile = nil
	if err == nil && user.ID == s.User.ID {
		s.notifyProfile = user.Notify
		if s.notifyProfile == nil {
			s.notifyProfile = &mattermost.NotifyProperties{}
		}
	}
	return s.notifyProfile
}

func channelNotifications(profile *mattermost.NotifyProperties, member mattermost.NotifyProperties, muted bool) (mode string, silent bool) {
	if profile == nil || muted || member.MarkUnread == "mention" {
		return "none", true
	}
	mode = member.Desktop
	if mode == "" || mode == "default" {
		mode = profile.Desktop
	}
	switch mode {
	case "all", "mention", "none":
	default:
		mode = "mention"
	}
	sound := member.Sound
	if sound == "" || sound == "default" {
		sound = profile.Sound
	}
	return mode, sound == "false" || sound == "off" || sound == "none"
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
