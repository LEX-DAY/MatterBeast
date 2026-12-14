package main

import (
	"bytes"
	"encoding/base64"
	"errors"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/ri0n/matterleast/internal/mattermost"
)

func (d *Desktop) ServerEmojis(key, term string, page int) ([]mattermost.Emoji, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	return s.client.Emojis(s.ctx, term, page)
}

func (d *Desktop) ServerMedia(key, channel, kind, term string, page int) ([]mattermost.File, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	files, err := s.client.SearchMedia(s.ctx, "", kind, term, page)
	if !errors.Is(err, mattermost.StatusError(http.StatusNotFound)) &&
		!errors.Is(err, mattermost.StatusError(http.StatusNotImplemented)) {
		return files, err
	}
	chat, err := s.client.Channel(s.ctx, channel)
	if err != nil {
		return nil, err
	}
	if chat.TeamID == "" {
		teams, err := s.client.Teams(s.ctx)
		if err != nil {
			return nil, err
		}
		if len(teams) != 1 {
			return nil, errors.New("Поиск файлов на этом сервере доступен из канала команды")
		}
		chat.TeamID = teams[0].ID
	}
	if !mattermost.ValidID(chat.TeamID) {
		return nil, errors.New("Сервер не поддерживает поиск файлов для этого чата")
	}
	return s.client.SearchMedia(s.ctx, chat.TeamID, kind, term, page)
}

func (d *Desktop) UploadClipboardImage(key, channel, encoded string) (mattermost.File, error) {
	s, err := d.current(key)
	if err != nil {
		return mattermost.File{}, err
	}
	data, err := decodeAttachment(encoded, mattermost.MaxMedia)
	if err != nil {
		return mattermost.File{}, err
	}
	extension := mattermost.RasterExtension(http.DetectContentType(data))
	if extension == "" {
		return mattermost.File{}, errors.New("Выберите изображение PNG, JPEG, GIF или WebP")
	}
	return s.client.Upload(s.ctx, channel, "clipboard."+extension, bytes.NewReader(data))
}

func (d *Desktop) UploadDraftFile(key, channel, name, encoded string) (mattermost.File, error) {
	s, err := d.current(key)
	if err != nil {
		return mattermost.File{}, err
	}
	if name == "" || filepath.Base(name) != name || name == "." || name == ".." ||
		strings.ContainsAny(name, "/\\\x00\r\n") || len(name) > 1024 {
		return mattermost.File{}, errors.New("Недопустимое имя файла")
	}
	data, err := decodeAttachment(encoded, mattermost.MaxUpload)
	if err != nil {
		return mattermost.File{}, err
	}
	return s.client.Upload(s.ctx, channel, name, bytes.NewReader(data))
}

func decodeAttachment(encoded string, limit int) ([]byte, error) {
	if len(encoded) > base64.StdEncoding.EncodedLen(limit) {
		return nil, errors.New("Размер вложения превышает лимит")
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(data) > limit {
		return nil, errors.New("Не удалось прочитать вложение")
	}
	return data, nil
}

func (d *Desktop) ReuseMedia(key, channel, id string) (mattermost.File, error) {
	s, err := d.current(key)
	if err != nil {
		return mattermost.File{}, err
	}
	if !mattermost.ValidID(channel) {
		return mattermost.File{}, errors.New("Чат недоступен")
	}
	item, err := s.client.FileInfo(s.ctx, id)
	if err != nil {
		return mattermost.File{}, err
	}
	if item.Size > mattermost.MaxMedia {
		return mattermost.File{}, errors.New("Размер изображения превышает 10 МБ")
	}
	data, kind, err := s.client.FileImage(s.ctx, id, false)
	if err != nil {
		return mattermost.File{}, err
	}
	if len(data) > mattermost.MaxMedia {
		return mattermost.File{}, errors.New("Размер изображения превышает 10 МБ")
	}
	if kind != "image/gif" && kind != "image/webp" {
		return mattermost.File{}, errors.New("Выберите GIF или стикер WebP")
	}
	extension := mattermost.RasterExtension(kind)
	name := item.Name
	if !strings.HasSuffix(strings.ToLower(name), "."+extension) {
		name = "image." + extension
	}
	return s.client.Upload(s.ctx, channel, name, bytes.NewReader(data))
}
