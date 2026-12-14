package main

import (
	"errors"
	"strings"

	"github.com/ri0n/matterleast/internal/deeplink"
	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type linkRequest struct {
	target deeplink.Link
	err    error
}

type Destination struct {
	Channel Conversation `json:"channel"`
	PostID  string       `json:"postID"`
	RootID  string       `json:"rootID"`
}

func (d *Desktop) queueLink(raw string) {
	if raw == "" {
		return
	}
	target, err := deeplink.Parse(raw)
	d.mu.Lock()
	d.link = &linkRequest{target, err}
	d.mu.Unlock()
}

func (d *Desktop) ResolveLink(key string) (*Destination, error) {
	d.mu.RLock()
	request := d.link
	d.mu.RUnlock()
	if request == nil {
		return nil, nil
	}
	if request.err != nil {
		d.clearLink(request)
		return nil, request.err
	}
	s, err := d.current(key)
	if err != nil || key == "" {
		return nil, errors.New("Войдите в Mattermost, чтобы открыть чат по ссылке")
	}
	if !request.target.Matches(s.Server) {
		return nil, errors.New("Ссылка ведёт на другой сервер. Войдите в нужную учётную запись")
	}
	dest, err := s.resolve(request.target)
	if s.ctx.Err() == nil {
		d.clearLink(request)
	}
	return dest, err
}

func (d *Desktop) clearLink(request *linkRequest) {
	d.mu.Lock()
	if d.link == request {
		d.link = nil
	}
	d.mu.Unlock()
}

func (d *Desktop) PendingServer() (string, error) {
	d.mu.RLock()
	request := d.link
	d.mu.RUnlock()
	if request == nil || request.err != nil {
		return "", nil
	}
	return d.serverForLink(request.target)
}

func (d *Desktop) serverForLink(link deeplink.Link) (string, error) {
	if active := d.active(); active != nil && link.Matches(active.Server) {
		return active.Server, nil
	}
	servers, err := d.Servers()
	if err != nil {
		return "", err
	}
	for _, server := range servers {
		if link.Matches(server) {
			return server, nil
		}
	}
	return "", nil
}

func (s *session) resolve(link deeplink.Link) (*Destination, error) {
	var channel mattermost.Channel
	var post mattermost.Post
	var err error
	switch {
	case link.Kind == "messages" && strings.HasPrefix(link.Name, "@"):
		user, lookupErr := s.client.UserNamed(s.ctx, strings.TrimPrefix(link.Name, "@"))
		if lookupErr != nil {
			return nil, lookupErr
		}
		s.cacheUsers([]mattermost.User{user})
		channel, err = s.client.Direct(s.ctx, s.User.ID, user.ID)
	case link.Kind == "messages":
		channel, err = s.client.Channel(s.ctx, link.Name)
	case link.Kind == "channels":
		channel, err = s.client.ChannelNamed(s.ctx, link.Team, link.Name)
	case link.Kind == "pl":
		post, err = s.client.Post(s.ctx, link.Name)
		if err != nil {
			return nil, err
		}
		channel, err = s.client.Channel(s.ctx, post.ChannelID)
	}
	if err != nil {
		return nil, err
	}
	if !mattermost.ValidID(channel.ID) {
		return nil, errors.New("Сервер не вернул чат для этой ссылки")
	}
	return &Destination{Channel: s.conversation(channel, nil, nil), PostID: post.ID, RootID: post.RootID}, nil
}

func (d *Desktop) OpenURL(raw string) error {
	u, err := mattermost.ParseAddress(raw)
	if err != nil {
		return errors.New("Не удалось открыть ссылку")
	}
	if u.Scheme == "https" {
		if link, err := deeplink.Parse(raw); err == nil {
			server, err := d.serverForLink(link)
			if err != nil {
				return err
			}
			if server != "" {
				d.queueLink(raw)
				runtime.EventsEmit(d.ctx, "desktop:link")
				return nil
			}
		}
	}
	switch u.Scheme {
	case "mattermost":
		if _, err := deeplink.Parse(raw); err != nil {
			return err
		}
		d.queueLink(raw)
		runtime.EventsEmit(d.ctx, "desktop:link")
	case "http", "https":
		runtime.BrowserOpenURL(d.ctx, u.String())
	default:
		return errors.New("Не поддерживается этот тип ссылки")
	}
	return nil
}

func (d *Desktop) RegisterProtocol() error {
	if err := registerProtocol(); err != nil {
		return errors.New("Не удалось зарегистрировать ссылки Mattermost в системе")
	}
	return nil
}
