package mattermost

import (
	"context"
	"net/http"
	"net/url"
)

type UserStatus struct {
	ID     string `json:"user_id"`
	Status string `json:"status"`
}

func ValidStatus(status string) bool {
	switch status {
	case "online", "away", "dnd", "offline":
		return true
	}
	return false
}

func (c *Client) Statuses(ctx context.Context, ids []string) ([]UserStatus, error) {
	if len(ids) == 0 || len(ids) > 100 {
		return nil, errInvalid
	}
	for _, id := range ids {
		if !ValidID(id) {
			return nil, errInvalid
		}
	}
	var statuses []UserStatus
	_, err := c.json(ctx, http.MethodPost, "/users/status/ids", nil, ids, &statuses)
	return statuses, err
}

func (c *Client) SupportsAcknowledgements(ctx context.Context) (bool, error) {
	var config struct {
		Priority         string `json:"PostPriority"`
		Acknowledgements string `json:"PostAcknowledgements"`
	}
	_, err := c.json(ctx, http.MethodGet, "/config/client", url.Values{"format": {"old"}}, nil, &config)
	return config.Priority == "true" && config.Acknowledgements == "true", err
}

func (c *Client) Acknowledge(ctx context.Context, post, user string) error {
	if !ValidID(post) || !ValidID(user) {
		return errInvalid
	}
	_, err := c.json(ctx, http.MethodPost, "/users/"+user+"/posts/"+post+"/ack", nil, nil, nil)
	return err
}
