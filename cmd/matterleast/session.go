package main

import (
	"context"
	"crypto/rand"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const credentialService = "MatterLeast.Go"
const credentialName = "session-v1"

type Desktop struct {
	mu       sync.RWMutex
	auth     sync.Mutex
	ctx      context.Context
	session  *session
	link     *linkRequest
	alerts   notificationService
	updateMu sync.Mutex
}

type session struct {
	SessionInfo
	client        *mattermost.Client
	ctx           context.Context
	cancel        context.CancelFunc
	connected     atomic.Bool
	personalToken bool
	mu            sync.Mutex
	profiles      map[string]mattermost.User
	teams         []mattermost.Team
	notifyMu      sync.Mutex
	notifyUntil   time.Time
	notifyProfile *mattermost.NotifyProperties
}

type SessionInfo struct {
	Key    string          `json:"key"`
	Server string          `json:"server"`
	User   mattermost.User `json:"user"`
	Notice string          `json:"notice"`
}

type credentials struct {
	Server string
	UserID string
	Token  string
	PAT    bool
}

func (d *Desktop) start(ctx context.Context) {
	d.mu.Lock()
	d.ctx = ctx
	d.mu.Unlock()
}

func (d *Desktop) stop() {
	d.mu.Lock()
	if d.session != nil {
		d.session.cancel()
		d.session = nil
	}
	d.mu.Unlock()
}

func (d *Desktop) connect(client *mattermost.Client, user mattermost.User, notice string, personalToken bool) SessionInfo {
	d.mu.Lock()
	defer d.mu.Unlock()
	ctx, cancel := context.WithCancel(d.ctx)
	info := SessionInfo{Key: rand.Text(), Server: client.Server(), User: user, Notice: notice}
	if d.session != nil {
		d.session.cancel()
	}
	s := &session{SessionInfo: info, client: client, ctx: ctx, cancel: cancel, personalToken: personalToken,
		profiles: map[string]mattermost.User{user.ID: user}}
	d.session = s
	go client.Subscribe(ctx, func(available bool) {
		if ctx.Err() == nil {
			s.connected.Store(available)
			runtime.EventsEmit(ctx, "desktop:connection", info.Key, available)
		}
	}, func(event mattermost.Event) {
		if ctx.Err() == nil {
			d.publish(info.Key, event)
		}
	})
	return info
}

func (d *Desktop) Restore() (*SessionInfo, error) {
	d.auth.Lock()
	defer d.auth.Unlock()
	if active := d.active(); active != nil {
		return &active.SessionInfo, nil
	}
	index, err := accounts()
	if err != nil || len(index.Servers) == 0 {
		return nil, err
	}
	return d.restoreServer(index, index.Servers[0])
}

func (d *Desktop) Login(server, login, password, code, token string) (SessionInfo, error) {
	d.auth.Lock()
	defer d.auth.Unlock()
	token = strings.TrimSpace(token)
	if strings.ContainsAny(token, " \t\r\n") || len(token) > 1024 {
		return SessionInfo{}, errors.New("Проверьте токен доступа")
	}
	client, err := mattermost.New(server, token)
	if err != nil {
		return SessionInfo{}, err
	}
	var user mattermost.User
	if token != "" {
		user, err = client.Me(d.ctx)
	} else {
		if strings.TrimSpace(login) == "" || password == "" {
			return SessionInfo{}, errors.New("Введите логин и пароль")
		}
		user, err = client.Login(d.ctx, strings.TrimSpace(login), password, strings.TrimSpace(code))
	}
	if err != nil {
		return SessionInfo{}, err
	}
	if !mattermost.ValidID(user.ID) {
		return SessionInfo{}, errors.New("Не удалось проверить учётную запись")
	}
	index, err := accounts()
	if err == nil {
		err = index.save(credentials{client.Server(), user.ID, client.Token(), token != ""})
	}
	notice := ""
	if err != nil {
		if d.active() != nil {
			return SessionInfo{}, err
		}
		notice = "Хранилище учётных данных недоступно. После перезапуска потребуется вход"
	}
	return d.connect(client, user, notice, token != ""), nil
}

func (d *Desktop) Logout(key string) error {
	d.auth.Lock()
	defer d.auth.Unlock()
	s, err := d.current(key)
	if err != nil {
		return err
	}
	index, err := accounts()
	if err != nil {
		return err
	}
	if err := index.remove(s.Server); err != nil {
		return err
	}
	if !s.personalToken {
		if err := s.client.Logout(s.ctx); err != nil && !errors.Is(err, mattermost.StatusError(401)) {
			runtime.EventsEmit(d.ctx, "desktop:logout-warning")
		}
	}
	d.stop()
	return nil
}

func (d *Desktop) active() *session {
	d.mu.RLock()
	defer d.mu.RUnlock()
	return d.session
}

func (d *Desktop) current(key string) (*session, error) {
	s := d.active()
	if s == nil || key == "" || s.Key != key {
		return nil, errors.New("Войдите в свою учётную запись")
	}
	return s, nil
}

func (d *Desktop) Connection(key string) bool {
	s, err := d.current(key)
	return err == nil && s.connected.Load()
}
