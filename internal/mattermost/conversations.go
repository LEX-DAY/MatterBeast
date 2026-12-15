package mattermost

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

var errInvalid = errors.New("Некорректный адрес чата или сообщения")

func (c *Client) Channels(ctx context.Context) ([]Channel, error) {
	var channels []Channel
	_, err := c.json(ctx, http.MethodGet, "/users/me/channels", nil, nil, &channels)
	return channels, err
}

func (c *Client) Memberships(ctx context.Context) ([]Membership, error) {
	const batch = 200
	var memberships []Membership
	for page := 0; ; page++ {
		query := url.Values{"page": {strconv.Itoa(page)}, "per_page": {strconv.Itoa(batch)}}
		var part []Membership
		if _, err := c.json(ctx, http.MethodGet, "/users/me/channel_members", query, nil, &part); err != nil {
			return nil, err
		}
		memberships = append(memberships, part...)
		if len(part) < batch {
			return memberships, nil
		}
	}
}

func (c *Client) ChannelMember(ctx context.Context, channel, user string) (Membership, error) {
	var member Membership
	if !ValidID(channel) || !ValidID(user) {
		return member, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/channels/"+channel+"/members/"+user, nil, nil, &member)
	return member, err
}

func (c *Client) Categories(ctx context.Context, teamID string) ([]Category, error) {
	if !ValidID(teamID) {
		return nil, errInvalid
	}
	var result struct {
		Categories []Category `json:"categories"`
	}
	_, err := c.json(ctx, http.MethodGet, "/users/me/teams/"+teamID+"/channels/categories", nil, nil, &result)
	return result.Categories, err
}

func (c *Client) Channel(ctx context.Context, id string) (Channel, error) {
	var channel Channel
	if !ValidID(id) {
		return channel, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/channels/"+id, nil, nil, &channel)
	return channel, err
}

func (c *Client) ChannelNamed(ctx context.Context, team, name string) (Channel, error) {
	var channel Channel
	if !ValidName(team) || !ValidName(name) {
		return channel, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/teams/name/"+team+"/channels/name/"+name, nil, nil, &channel)
	return channel, err
}

func (c *Client) Direct(ctx context.Context, me, other string) (Channel, error) {
	var channel Channel
	if !ValidID(me) || !ValidID(other) {
		return channel, errInvalid
	}
	_, err := c.json(ctx, http.MethodPost, "/channels/direct", nil, []string{me, other}, &channel)
	return channel, err
}

func (c *Client) UserNamed(ctx context.Context, username string) (User, error) {
	var user User
	if !ValidName(username) {
		return user, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/users/username/"+username, nil, nil, &user)
	return user, err
}

func (c *Client) Users(ctx context.Context, ids []string) ([]User, error) {
	var users []User
	for _, id := range ids {
		if !ValidID(id) {
			return nil, errInvalid
		}
	}
	_, err := c.json(ctx, http.MethodPost, "/users/ids", nil, ids, &users)
	return users, err
}

func (c *Client) SearchUsers(ctx context.Context, query string) ([]User, error) {
	var users []User
	query = strings.TrimSpace(query)
	if len(query) == 0 || len(query) > 256 {
		return nil, errors.New("Введите имя или логин")
	}
	_, err := c.json(ctx, http.MethodPost, "/users/search", nil, map[string]any{"term": query, "limit": 20}, &users)
	return users, err
}

func (c *Client) View(ctx context.Context, id string) error {
	if !ValidID(id) {
		return errInvalid
	}
	_, err := c.json(ctx, http.MethodPost, "/channels/members/me/view", nil, map[string]any{
		"channel_id": id, "collapsed_threads_supported": true,
	}, nil)
	return err
}
