package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/zalando/go-keyring"
)

var errStore = errors.New("Не удалось открыть хранилище учётных данных")
var errSignIn = errors.New("Войдите снова, чтобы восстановить сеанс")

// Keep the index separate from the per-server tokens. The Windows vault limits
// the size of each entry. All operations run under Desktop.auth.
type accountIndex struct {
	Servers []string
}

func accountName(server string) string {
	return fmt.Sprintf("server-v2-%x", sha256.Sum256([]byte(server)))
}

func (index accountIndex) write() error {
	value, err := json.Marshal(index)
	if err != nil || keyring.Set(credentialService, credentialName, string(value)) != nil {
		return errStore
	}
	return nil
}

func (index accountIndex) first(server string) accountIndex {
	servers := []string{server}
	for _, other := range index.Servers {
		if other != server {
			servers = append(servers, other)
		}
	}
	return accountIndex{servers}
}

func accounts() (accountIndex, error) {
	raw, err := keyring.Get(credentialService, credentialName)
	if errors.Is(err, keyring.ErrNotFound) {
		return accountIndex{[]string{}}, nil
	}
	if err != nil {
		return accountIndex{}, errStore
	}
	var index accountIndex
	if json.Unmarshal([]byte(raw), &index) != nil {
		return accountIndex{}, errSignIn
	}
	if index.Servers != nil {
		return index, nil
	}
	// Migrate the original single-session record only after its token has
	// been saved separately. A failed migration leaves the old entry usable.
	var old credentials
	if json.Unmarshal([]byte(raw), &old) != nil || old.Token == "" || !mattermost.ValidID(old.UserID) {
		return accountIndex{}, errSignIn
	}
	client, err := mattermost.New(old.Server, old.Token)
	if err != nil || client.Server() != old.Server {
		return accountIndex{}, errSignIn
	}
	index = index.first(old.Server)
	if err := keyring.Set(credentialService, accountName(old.Server), raw); err != nil {
		return accountIndex{}, errStore
	}
	return index, index.write()
}

func (index accountIndex) save(saved credentials) error {
	value, err := json.Marshal(saved)
	if err != nil || keyring.Set(credentialService, accountName(saved.Server), string(value)) != nil {
		return errStore
	}
	if err := index.first(saved.Server).write(); err != nil {
		if !slices.Contains(index.Servers, saved.Server) {
			if cleanup := keyring.Delete(credentialService, accountName(saved.Server)); cleanup != nil {
				return errors.New("Не удалось удалить незавершённый сеанс из хранилища")
			}
		}
		return err
	}
	return nil
}

func (index accountIndex) remove(server string) error {
	pos := slices.Index(index.Servers, server)
	if pos < 0 {
		return nil
	}
	if err := keyring.Delete(credentialService, accountName(server)); err != nil && !errors.Is(err, keyring.ErrNotFound) {
		return errors.New("Не удалось удалить сохранённый сеанс")
	}
	index.Servers = slices.Delete(index.Servers, pos, pos+1)
	return index.write()
}

func (d *Desktop) Servers() ([]string, error) {
	d.auth.Lock()
	defer d.auth.Unlock()
	index, err := accounts()
	if err != nil {
		return nil, err
	}
	if s := d.active(); s != nil {
		index = index.first(s.Server)
	}
	return index.Servers, nil
}

func (d *Desktop) SwitchServer(server string) (*SessionInfo, error) {
	d.auth.Lock()
	defer d.auth.Unlock()
	if s := d.active(); s != nil && s.Server == server {
		return &s.SessionInfo, nil
	}
	index, err := accounts()
	if err != nil {
		return nil, err
	}
	return d.restoreServer(index, server)
}

func (d *Desktop) restoreServer(index accountIndex, server string) (*SessionInfo, error) {
	if !slices.Contains(index.Servers, server) {
		return nil, errors.New("Сервер не добавлен")
	}
	raw, err := keyring.Get(credentialService, accountName(server))
	if err != nil && !errors.Is(err, keyring.ErrNotFound) {
		return nil, errStore
	}
	var saved credentials
	if json.Unmarshal([]byte(raw), &saved) != nil || saved.Server != server || saved.Token == "" {
		return nil, errSignIn
	}
	client, err := mattermost.New(server, saved.Token)
	if err != nil {
		return nil, err
	}
	user, err := client.Me(d.ctx)
	if err != nil {
		return nil, err
	}
	if !mattermost.ValidID(user.ID) || user.ID != saved.UserID {
		return nil, errSignIn
	}
	notice := ""
	if index.Servers[0] != server && index.first(server).write() != nil {
		notice = "Не удалось запомнить выбор сервера"
	}
	info := d.connect(client, user, notice, saved.PAT)
	return &info, nil
}

func (d *Desktop) ForgetServer(server string) error {
	d.auth.Lock()
	defer d.auth.Unlock()
	if active := d.active(); active != nil && active.Server == server {
		return errors.New("Чтобы удалить текущий сервер, выйдите из аккаунта")
	}
	index, err := accounts()
	if err != nil {
		return err
	}
	return index.remove(server)
}
