package mattermost

import (
	"context"
	"time"

	"github.com/gorilla/websocket"
)

type Event struct {
	Name  string         `json:"event"`
	Data  map[string]any `json:"data"`
	Scope struct {
		ChannelID string `json:"channel_id"`
	} `json:"broadcast"`
}

func (c *Client) Subscribe(ctx context.Context, ready func(bool), event func(Event)) {
	delay := time.Second
	for ctx.Err() == nil {
		connected := c.stream(ctx, ready, event)
		ready(false)
		if connected {
			delay = time.Second
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
			delay = min(delay*2, 30*time.Second)
		}
	}
}

func (c *Client) stream(ctx context.Context, ready func(bool), event func(Event)) bool {
	u := *c.base
	u.Path += "/api/v4/websocket"
	u.Scheme = "wss"
	if c.base.Scheme == "http" {
		u.Scheme = "ws"
	}
	conn, resp, err := websocket.DefaultDialer.DialContext(ctx, u.String(), nil)
	if err != nil {
		if resp != nil && resp.Body != nil {
			resp.Body.Close()
		}
		return false
	}
	defer conn.Close()
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()
	const idleTimeout = 70 * time.Second
	conn.SetReadLimit(8 << 20)
	conn.SetReadDeadline(time.Now().Add(idleTimeout))
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(idleTimeout))
	})
	conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
	if conn.WriteJSON(map[string]any{"seq": 1, "action": "authentication_challenge",
		"data": map[string]string{"token": c.token}}) != nil {
		return false
	}
	done := make(chan struct{})
	defer close(done)
	go func() {
		ticker := time.NewTicker(25 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				if err := conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(10*time.Second)); err != nil {
					conn.Close()
					return
				}
			}
		}
	}()
	connected := false
	for ctx.Err() == nil {
		var incoming struct {
			Event
			Status string `json:"status"`
			Reply  int    `json:"seq_reply"`
		}
		if conn.ReadJSON(&incoming) != nil {
			break
		}
		if incoming.Reply == 1 && incoming.Status != "OK" {
			break
		}
		if !connected && (incoming.Reply == 1 || incoming.Name == "hello") {
			connected = true
			ready(true)
		}
		if connected && incoming.Name != "" {
			event(incoming.Event)
		}
	}
	return connected
}
