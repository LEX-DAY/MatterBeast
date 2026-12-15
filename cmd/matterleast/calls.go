package main

import (
	"errors"
	"net/url"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type CallView struct {
	Active  bool  `json:"active"`
	Enabled *bool `json:"enabled"`
	Screen  *bool `json:"screen"`
	Video   *bool `json:"video"`
}

func (d *Desktop) CallStatus(key, channel string, details bool) (CallView, error) {
	s, err := d.current(key)
	if err != nil {
		return CallView{}, err
	}
	state, err := s.client.ChannelCall(s.ctx, channel)
	if err == mattermost.StatusError(404) {
		return CallView{}, errors.New("Mattermost Calls недоступен на сервере")
	}
	if err != nil {
		return CallView{}, err
	}
	view := CallView{Active: state.Active(), Enabled: state.Enabled}
	if details {
		config, err := s.client.CallCapabilities(s.ctx)
		if err != nil {
			return view, err
		}
		view.Screen, view.Video = config.Screen, config.Video
	}
	return view, nil
}

func (d *Desktop) OpenCall(key, id string) error {
	s, err := d.current(key)
	if err != nil {
		return err
	}
	link, err := s.callURL(id)
	if err != nil {
		return err
	}
	if _, err := d.current(key); err != nil {
		return err
	}
	runtime.BrowserOpenURL(d.ctx, link)
	return nil
}

func (s *session) callURL(id string) (string, error) {
	channel, err := s.client.Channel(s.ctx, id)
	if err != nil {
		return "", err
	}
	if channel.ID != id {
		return "", errors.New("Сервер вернул другой канал")
	}
	var team string
	for _, entry := range s.listTeams() {
		if mattermost.ValidName(entry.Name) && (channel.TeamID == "" || entry.ID == channel.TeamID) {
			team = entry.Name
			break
		}
	}
	state, err := s.client.ChannelCall(s.ctx, id)
	active := err == nil && state.Active() && mattermost.ValidID(state.Call.PostID)
	switch channel.Type {
	case "D", "G":
		if active {
			return url.JoinPath(s.client.Server(), "_redirect", "pl", state.Call.PostID)
		}
	case "O", "P":
		if team == "" {
			return "", errors.New("Команда этого канала недоступна в Mattermost")
		}
		if active {
			return url.JoinPath(s.client.Server(), team, "pl", state.Call.PostID)
		}
	default:
		return "", errors.New("Этот тип переписки не поддерживает звонки")
	}
	if mattermost.ValidName(channel.Name) {
		return url.JoinPath(s.client.Server(), team, "channels", channel.Name)
	}
	return "", errors.New("Не удалось открыть этот чат в Mattermost")
}
