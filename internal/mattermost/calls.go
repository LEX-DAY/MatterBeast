package mattermost

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"
)

const callsPath = "/plugins/com.mattermost.calls"

type ChannelCall struct {
	ChannelID string `json:"channel_id"`
	Enabled   *bool  `json:"enabled"`
	Call      *struct {
		PostID string `json:"post_id"`
		ID     string `json:"id"`
		EndAt  int64  `json:"end_at"`
	} `json:"call"`
}

func (c ChannelCall) Active() bool {
	return c.Call != nil && ValidID(c.Call.ID) && c.Call.EndAt == 0
}

func (p Post) CallInProgress() bool {
	if p.Type != "custom_calls" {
		return false
	}
	var ended int64
	return len(p.Props.CallEndAt) == 0 || (json.Unmarshal(p.Props.CallEndAt, &ended) == nil && ended == 0)
}

type CallCapabilities struct {
	Screen *bool `json:"AllowScreenSharing"`
	Video  *bool `json:"EnableVideo"`
}

func (c *Client) ChannelCall(ctx context.Context, channel string) (ChannelCall, error) {
	var state ChannelCall
	if !ValidID(channel) {
		return state, errInvalid
	}
	err := c.callsJSON(ctx, "/"+channel, &state)
	if err == nil && state.ChannelID != channel {
		err = errors.New("Сервер вернул состояние другого канала")
	}
	return state, err
}

func (c *Client) CallCapabilities(ctx context.Context) (CallCapabilities, error) {
	var config CallCapabilities
	err := c.callsJSON(ctx, "/config", &config)
	return config, err
}

func (c *Client) callsJSON(ctx context.Context, path string, result any) error {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	resp, err := c.requestAt(ctx, http.MethodGet, callsPath+path, nil, nil, "")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(result); err != nil {
		return errors.New("Mattermost Calls вернул ответ в неожиданном формате")
	}
	return nil
}
