package main

import (
	"errors"
	"net/http"
	"strings"

	"github.com/ri0n/matterleast/internal/mattermost"
)

type SearchHit struct {
	ID     string `json:"id"`
	RootID string `json:"rootID"`
	Author string `json:"author"`
	Text   string `json:"text"`
	At     int64  `json:"at"`
}

func (d *Desktop) SearchChat(key, channel, query string) ([]SearchHit, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	posts, err := s.client.SearchChat(s.ctx, channel, "", query)
	if errors.Is(err, mattermost.StatusError(http.StatusNotFound)) {
		chat, lookupErr := s.client.Channel(s.ctx, channel)
		if lookupErr != nil {
			return nil, lookupErr
		}
		team := chat.TeamID
		if team == "" {
			teams, loadErr := s.client.Teams(s.ctx)
			if loadErr != nil {
				return nil, loadErr
			}
			if len(teams) > 0 {
				team = teams[0].ID
			}
		}
		if !mattermost.ValidID(team) {
			return nil, errors.New("Сервер не поддерживает поиск в этом чате")
		}
		posts, err = s.client.SearchChat(s.ctx, channel, team, query)
	}
	if errors.Is(err, mattermost.StatusError(http.StatusNotImplemented)) {
		return nil, errors.New("На сервере отключён поиск сообщений")
	}
	if err != nil {
		return nil, err
	}
	authors := make([]string, 0, len(posts))
	for _, post := range posts {
		authors = append(authors, post.UserID)
	}
	s.loadUsers(authors)
	hits := make([]SearchHit, 0, len(posts))
	for _, post := range posts {
		user, _ := s.profile(post.UserID)
		text := strings.Join(strings.Fields(post.Message), " ")
		runes := []rune(text)
		if len(runes) > 320 {
			text = string(runes[:320]) + "…"
		}
		if text == "" && len(post.FileIDs) > 0 {
			text = "Вложение"
		}
		hits = append(hits, SearchHit{ID: post.ID, RootID: post.RootID, Author: user.Label(), Text: text, At: post.CreateAt})
	}
	return hits, nil
}
