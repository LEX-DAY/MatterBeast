package main

import (
	"encoding/json"
	"errors"
	"net/url"
	"strconv"
	"strings"

	"github.com/ri0n/matterleast/internal/mattermost"
)

type MessageCard struct {
	Author string `json:"author,omitempty"`
	Title  string `json:"title,omitempty"`
	Link   string `json:"link,omitempty"`
	HTML   string `json:"html,omitempty"`
}

func permalinkPreview(post mattermost.Post) (mattermost.Post, bool) {
	for _, embed := range post.Metadata.Embeds {
		if embed.Type != "permalink" {
			continue
		}
		var data struct {
			Post mattermost.Post `json:"post"`
		}
		if json.Unmarshal(embed.Data, &data) == nil && mattermost.ValidID(data.Post.ID) && data.Post.DeleteAt == 0 {
			return data.Post, true
		}
	}
	return mattermost.Post{}, false
}

func (s *session) messageCards(post mattermost.Post) []MessageCard {
	cards := attachmentCards(post)
	if original, ok := permalinkPreview(post); ok {
		author, _ := s.profile(original.UserID)
		cards = append(cards, MessageCard{
			Author: author.Label(), Title: "Исходное сообщение",
			Link: s.client.Server() + "/pl/" + original.ID, HTML: renderMarkdown(previewText(original)),
		})
	}
	return cards
}

func attachmentCards(post mattermost.Post) []MessageCard {
	attachments := post.Props.Attachments
	cards := make([]MessageCard, 0, min(len(attachments), 10))
	for _, attachment := range attachments[:min(len(attachments), 10)] {
		parts := []string{attachment.Pretext, attachment.Text}
		for _, field := range attachment.Fields[:min(len(attachment.Fields), 25)] {
			var value string
			switch v := field.Value.(type) {
			case string:
				value = v
			case float64:
				value = strconv.FormatFloat(v, 'f', -1, 64)
			}
			parts = append(parts, field.Title+"\n"+value)
		}
		body := strings.TrimSpace(strings.Join(parts, "\n\n"))
		if body == "" && attachment.Title == "" {
			body = attachment.Fallback
		}
		if body == "" && attachment.Title == "" && attachment.Author == "" {
			continue
		}
		cards = append(cards, MessageCard{Author: attachment.Author, Title: attachment.Title,
			Link: attachment.TitleLink, HTML: renderMarkdown(body)})
	}
	return cards
}

func (d *Desktop) Forward(key, id, destination, comment string) (Message, error) {
	s, err := d.current(key)
	if err != nil {
		return Message{}, err
	}
	if !mattermost.ValidID(destination) {
		return Message{}, errors.New("Выберите канал для пересылки")
	}
	original, err := s.client.Post(s.ctx, id)
	if err != nil {
		return Message{}, err
	}
	if original.ID != id || original.DeleteAt != 0 || strings.HasPrefix(original.Type, "system_") ||
		original.Type == "burn_on_read" {
		return Message{}, errors.New("Это сообщение недоступно для пересылки")
	}
	source, err := s.client.Channel(s.ctx, original.ChannelID)
	if err != nil {
		return Message{}, err
	}
	target, err := s.client.Channel(s.ctx, destination)
	if err != nil {
		return Message{}, err
	}
	if source.Type != "O" || target.Type != "O" {
		return Message{}, errors.New("Mattermost разрешает пересылку между открытыми каналами")
	}
	for _, team := range s.listTeams() {
		if team.ID == source.TeamID && mattermost.ValidName(team.Name) {
			link, err := url.JoinPath(s.client.Server(), team.Name, "pl", id)
			if err != nil {
				break
			}
			text := link
			if note := strings.TrimSpace(comment); note != "" {
				text += "\n\n" + note
			}
			return d.Send(key, destination, "", text, nil)
		}
	}
	return Message{}, errors.New("Не удалось получить ссылку на исходное сообщение")
}
