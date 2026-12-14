package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"sync/atomic"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/wailsapp/wails/v2/pkg/runtime"
	"github.com/zalando/go-keyring"
)

const credentialService = "MatterLeast.Go"
const credentialName = "session-v1"

type Desktop struct {
	mu      sync.RWMutex
	auth    sync.Mutex
	ctx     context.Context
	session *session
	link    *linkRequest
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
	value, err := keyring.Get(credentialService, credentialName)
	if errors.Is(err, keyring.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, errors.New("Не удалось открыть хранилище учётных данных")
	}
	var saved credentials
	if json.Unmarshal([]byte(value), &saved) != nil || saved.Token == "" {
		return nil, errors.New("Войдите снова, чтобы восстановить сеанс")
	}
	client, err := mattermost.New(saved.Server, saved.Token)
	if err != nil {
		return nil, err
	}
	user, err := client.Me(d.ctx)
	if err != nil {
		return nil, err
	}
	if !mattermost.ValidID(user.ID) || user.ID != saved.UserID {
		return nil, errors.New("Войдите снова, чтобы подтвердить учётную запись")
	}
	info := d.connect(client, user, "", saved.PAT)
	return &info, nil
}

func (d *Desktop) Login(server, login, password, code, token string) (SessionInfo, error) {
	d.auth.Lock()
	defer d.auth.Unlock()
	if d.active() != nil {
		return SessionInfo{}, errors.New("Выйдите из текущей учётной записи, чтобы подключить другую")
	}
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
	saved, err := json.Marshal(credentials{client.Server(), user.ID, client.Token(), token != ""})
	if err != nil {
		return SessionInfo{}, errors.New("Не удалось подготовить данные сеанса")
	}
	notice := ""
	if err := keyring.Set(credentialService, credentialName, string(saved)); err != nil {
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
	if err := keyring.Delete(credentialService, credentialName); err != nil && !errors.Is(err, keyring.ErrNotFound) {
		return errors.New("Не удалось удалить сохранённый сеанс")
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
