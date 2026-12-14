package mattermost

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
)

const SearchPage = 60

var channelModifier = regexp.MustCompile(`(?i)(^|\s)-?in:`)

func (c *Client) SearchChat(ctx context.Context, channel, teamID, query string) ([]Post, error) {
	query = strings.TrimSpace(query)
	if !ValidID(channel) || (teamID != "" && !ValidID(teamID)) {
		return nil, errInvalid
	}
	if query == "" || len(query) > 1024 {
		return nil, errors.New("Введите текст для поиска длиной до 1024 байт")
	}
	if channelModifier.MatchString(query) {
		return nil, errors.New("Поиск уже ограничен текущим чатом. Уберите фильтр in:")
	}
	path := "/posts/search"
	if teamID != "" {
		path = "/teams/" + teamID + path
	}
	var list PostList
	_, err := c.json(ctx, http.MethodPost, path, nil, map[string]any{
		"terms": "in:" + channel + " " + query, "is_or_search": false, "per_page": SearchPage,
	}, &list)
	if err != nil {
		return nil, err
	}
	found := make([]Post, 0, min(len(list.Order), SearchPage))
	for _, id := range list.Order {
		post, ok := list.Posts[id]
		if ok && post.ChannelID == channel && ValidID(post.ID) && post.DeleteAt == 0 {
			found = append(found, post)
			if len(found) == SearchPage {
				break
			}
		}
	}
	return found, nil
}
