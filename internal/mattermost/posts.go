package mattermost

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

const HistoryPage = 50

func (c *Client) History(ctx context.Context, channel, before, after string, limit int) (PostList, error) {
	var posts PostList
	if !ValidID(channel) || (before != "" && !ValidID(before)) || (after != "" && !ValidID(after)) {
		return posts, errInvalid
	}
	query := url.Values{
		"per_page": {strconv.Itoa(limit)}, "collapsedThreads": {"true"}, "skipFetchThreads": {"true"},
	}
	if before != "" {
		query.Set("before", before)
	}
	if after != "" {
		query.Set("after", after)
	}
	_, err := c.json(ctx, http.MethodGet, "/channels/"+channel+"/posts", query, nil, &posts)
	return posts, err
}

func (c *Client) Thread(ctx context.Context, root string) (PostList, error) {
	var posts PostList
	if !ValidID(root) {
		return posts, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/posts/"+root+"/thread", nil, nil, &posts)
	return posts, err
}

func (c *Client) Post(ctx context.Context, id string) (Post, error) {
	var post Post
	if !ValidID(id) {
		return post, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/posts/"+id, nil, nil, &post)
	return post, err
}

func (c *Client) Send(ctx context.Context, channel, root, message string, files []string) (Post, error) {
	return c.send(ctx, channel, root, message, files, false)
}

func (c *Client) SendWithReceipt(ctx context.Context, channel, message string, files []string) (Post, error) {
	return c.send(ctx, channel, "", message, files, true)
}

func (c *Client) send(ctx context.Context, channel, root, message string, files []string, receipt bool) (Post, error) {
	var post Post
	if !ValidID(channel) || (root != "" && !ValidID(root)) {
		return post, errInvalid
	}
	if len(message) > 65535 || (strings.TrimSpace(message) == "" && len(files) == 0) || len(files) > 10 {
		return post, errors.New("Введите сообщение или добавьте вложение")
	}
	for _, id := range files {
		if !ValidID(id) {
			return post, errInvalid
		}
	}
	body := map[string]any{"channel_id": channel, "root_id": root, "message": message}
	if len(files) > 0 {
		body["file_ids"] = files
	}
	if receipt {
		body["metadata"] = map[string]any{"priority": map[string]any{"priority": "important", "requested_ack": true}}
	}
	_, err := c.json(ctx, http.MethodPost, "/posts", nil, body, &post)
	return post, err
}

func (c *Client) Edit(ctx context.Context, id, message string, files []string) (Post, error) {
	var post Post
	if !ValidID(id) {
		return post, errInvalid
	}
	if len(message) > 65535 || len(files) > 10 || (files != nil && len(files) == 0 && strings.TrimSpace(message) == "") {
		return post, errors.New("Введите сообщение или добавьте вложение")
	}
	body := map[string]any{"message": message}
	if files != nil {
		for _, file := range files {
			if !ValidID(file) {
				return post, errInvalid
			}
		}
		body["file_ids"] = files
	}
	_, err := c.json(ctx, http.MethodPut, "/posts/"+id+"/patch", nil, body, &post)
	if err == nil && files != nil && !slices.Equal(sortedIDs(files), sortedIDs(post.FileIDs)) {
		return post, errors.New("Сервер сохранил сообщение с другим набором вложений. Проверьте вложения в чате")
	}
	return post, err
}

func sortedIDs(ids []string) []string {
	ids = slices.Clone(ids)
	slices.Sort(ids)
	return ids
}

func (c *Client) Delete(ctx context.Context, id string) error {
	if !ValidID(id) {
		return errInvalid
	}
	_, err := c.json(ctx, http.MethodDelete, "/posts/"+id, nil, nil, nil)
	return err
}

func (c *Client) Pinned(ctx context.Context, channel string) (PostList, error) {
	var posts PostList
	if !ValidID(channel) {
		return posts, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/channels/"+channel+"/pinned", nil, nil, &posts)
	return posts, err
}
