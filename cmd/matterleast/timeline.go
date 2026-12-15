package main

import (
	"bytes"
	"errors"
	"html"
	"sort"
	"strings"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	markdownhtml "github.com/yuin/goldmark/renderer/html"
)

var markdown = goldmark.New(
	goldmark.WithExtensions(extension.GFM),
	goldmark.WithRendererOptions(markdownhtml.WithHardWraps()),
)

type Message struct {
	ID               string                `json:"id"`
	Author           string                `json:"author"`
	Avatar           string                `json:"avatar"`
	At               int64                 `json:"at"`
	HTML             string                `json:"html"`
	Edited           bool                  `json:"edited"`
	Own              bool                  `json:"own"`
	System           bool                  `json:"system"`
	Replies          int                   `json:"replies"`
	Files            []mattermost.File     `json:"files"`
	Emojis           []mattermost.Emoji    `json:"emojis"`
	RequestedAck     bool                  `json:"requestedAck"`
	Acknowledgements []string              `json:"acknowledgements"`
	Reactions        []mattermost.Reaction `json:"reactions"`
	StatusNote       string                `json:"statusNote,omitempty"`
	Text             string                `json:"text"`
	RootID           string                `json:"rootID,omitempty"`
	Cards            []MessageCard         `json:"cards,omitempty"`
	CallInProgress   bool                  `json:"callInProgress,omitempty"`
}

type History struct {
	Messages []Message `json:"messages"`
	More     bool      `json:"more"`
}

type Preview struct {
	Text   string `json:"text"`
	Author string `json:"author"`
	At     int64  `json:"at"`
}

type PostDraft struct {
	Text  string            `json:"text"`
	Files []mattermost.File `json:"files"`
}

func (d *Desktop) History(key, channel, before, focus string) (History, error) {
	s, err := d.current(key)
	if err != nil {
		return History{}, err
	}
	if focus != "" {
		return s.around(channel, focus)
	}
	list, err := s.client.History(s.ctx, channel, before, "", mattermost.HistoryPage)
	if err != nil {
		return History{}, err
	}
	return History{s.messages(list), len(list.Order) >= mattermost.HistoryPage}, nil
}

func (s *session) around(channel, focus string) (History, error) {
	post, err := s.client.Post(s.ctx, focus)
	if err != nil {
		return History{}, err
	}
	if post.ChannelID != channel || post.RootID != "" {
		return History{}, errors.New("Сообщение находится в другой переписке")
	}
	before, err := s.client.History(s.ctx, channel, focus, "", mattermost.HistoryPage)
	if err != nil {
		return History{}, err
	}
	after, err := s.client.History(s.ctx, channel, "", focus, mattermost.HistoryPage)
	if err != nil {
		return History{}, err
	}
	result := s.messages(before, mattermost.PostList{Order: []string{post.ID}, Posts: map[string]mattermost.Post{post.ID: post}}, after)
	return History{result, len(before.Order) >= mattermost.HistoryPage}, nil
}

func (d *Desktop) Thread(key, root string) ([]Message, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	list, err := s.client.Thread(s.ctx, root)
	if err != nil {
		return nil, err
	}
	return s.messages(list), nil
}

func (d *Desktop) Pinned(key, channel string) ([]Message, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	list, err := s.client.Pinned(s.ctx, channel)
	if err != nil {
		return nil, err
	}
	return s.messages(list), nil
}

func (d *Desktop) Preview(key, channel string) (Preview, error) {
	s, err := d.current(key)
	if err != nil {
		return Preview{}, err
	}
	list, err := s.client.History(s.ctx, channel, "", "", 1)
	if err != nil || len(list.Order) == 0 {
		return Preview{}, err
	}
	post := list.Posts[list.Order[0]]
	text := previewText(post)
	author := ""
	if post.UserID == s.User.ID {
		author = "Вы"
	} else if user, ok := s.profile(post.UserID); ok {
		author = user.Label()
	}
	return Preview{text, author, post.CreateAt}, nil
}

func (d *Desktop) Send(key, channel, root, text string, files []string) (Message, error) {
	s, err := d.current(key)
	if err != nil {
		return Message{}, err
	}
	post, err := s.client.Send(s.ctx, channel, root, text, files)
	if err != nil {
		return Message{}, err
	}
	return s.message(post), nil
}

func (d *Desktop) Edit(key, id, text string, files []string) (Message, error) {
	s, err := d.current(key)
	if err != nil {
		return Message{}, err
	}
	post, err := s.client.Edit(s.ctx, id, text, files)
	if err != nil {
		return Message{}, err
	}
	if details, err := s.postFiles(post); err == nil {
		post.Metadata.Files = details
	}
	return s.message(post), nil
}

func (d *Desktop) Original(key, channel, id string) (PostDraft, error) {
	s, err := d.current(key)
	if err != nil {
		return PostDraft{}, err
	}
	post, err := s.client.Post(s.ctx, id)
	if err != nil {
		return PostDraft{}, err
	}
	if post.UserID != s.User.ID || post.ChannelID != channel || post.DeleteAt != 0 {
		return PostDraft{}, errors.New("Сообщение недоступно для редактирования")
	}
	files, err := s.postFiles(post)
	return PostDraft{Text: post.Message, Files: files}, err
}

func (d *Desktop) Message(key, id string) (Message, error) {
	s, err := d.current(key)
	if err != nil {
		return Message{}, err
	}
	post, err := s.client.Post(s.ctx, id)
	if err != nil {
		return Message{}, err
	}
	s.loadUsers([]string{post.UserID})
	return s.message(post), nil
}

func (d *Desktop) Delete(key, id string) error {
	s, err := d.current(key)
	if err != nil {
		return err
	}
	return s.client.Delete(s.ctx, id)
}

func (s *session) messages(lists ...mattermost.PostList) []Message {
	authors := make([]string, 0)
	posts := make(map[string]mattermost.Post)
	for _, list := range lists {
		for _, id := range list.Order {
			if post, ok := list.Posts[id]; ok && mattermost.ValidID(post.ID) && post.DeleteAt == 0 {
				posts[id] = post
				authors = append(authors, post.UserID)
				if original, ok := permalinkPreview(post); ok {
					authors = append(authors, original.UserID)
				}
			}
		}
	}
	s.loadUsers(authors)
	messages := make([]Message, 0, len(posts))
	for _, post := range posts {
		messages = append(messages, s.message(post))
	}
	sort.Slice(messages, func(i, j int) bool {
		if messages[i].At == messages[j].At {
			return messages[i].ID < messages[j].ID
		}
		return messages[i].At < messages[j].At
	})
	return messages
}

func renderMarkdown(text string) string {
	var body bytes.Buffer
	if err := markdown.Convert([]byte(text), &body); err != nil {
		return html.EscapeString(text)
	}
	return body.String()
}

func (s *session) message(post mattermost.Post) Message {
	user, _ := s.profile(post.UserID)
	var acknowledgements []string
	for _, ack := range post.Metadata.Acknowledgements {
		if mattermost.ValidID(ack.UserID) && ack.UserID != post.UserID {
			acknowledgements = append(acknowledgements, ack.UserID)
		}
	}
	var note string
	if user.Props != nil {
		note = user.Props.CustomStatus
	}
	return Message{post.ID, user.Label(), user.ID, post.CreateAt, renderMarkdown(post.Message),
		post.EditAt > 0, post.UserID == s.User.ID, strings.HasPrefix(post.Type, "system_"), post.ReplyCount,
		orderedPostFiles(post.FileIDs, post.Metadata.Files), post.Metadata.Emojis,
		post.Metadata.Priority.RequestedAck, acknowledgements, post.Metadata.Reactions, note, post.Message, post.RootID,
		s.messageCards(post), post.CallInProgress()}
}

func (s *session) postFiles(post mattermost.Post) ([]mattermost.File, error) {
	files := post.Metadata.Files
	if len(files) < len(post.FileIDs) {
		var err error
		files, err = s.client.PostFiles(s.ctx, post.ID)
		if err != nil {
			return nil, err
		}
	}
	return orderedPostFiles(post.FileIDs, files), nil
}

func orderedPostFiles(ids []string, metadata []mattermost.File) []mattermost.File {
	if ids == nil {
		return metadata
	}
	var files []mattermost.File
	for _, id := range ids {
		file := mattermost.File{ID: id, Name: "Вложение"}
		for _, details := range metadata {
			if details.ID == id {
				file = details
				break
			}
		}
		files = append(files, file)
	}
	return files
}
