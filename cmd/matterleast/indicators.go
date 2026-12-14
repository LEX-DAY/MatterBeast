package main

import (
	"errors"
	"net/http"
	"slices"

	"github.com/ri0n/matterleast/internal/mattermost"
)

func (d *Desktop) UserStatuses(key string, ids []string) (map[string]string, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	statuses, err := s.client.Statuses(s.ctx, ids)
	if err != nil {
		return nil, err
	}
	result := make(map[string]string, len(statuses))
	for _, status := range statuses {
		if slices.Contains(ids, status.ID) && mattermost.ValidStatus(status.Status) {
			result[status.ID] = status.Status
		}
	}
	return result, nil
}

type PeerReadState struct {
	ViewedAt    int64 `json:"viewedAt"`
	ReadThrough int64 `json:"readThrough"`
}

func (d *Desktop) PeerReadState(key, channel string) (PeerReadState, error) {
	var state PeerReadState
	s, err := d.current(key)
	if err != nil {
		return state, err
	}
	chat, err := s.client.Channel(s.ctx, channel)
	if err != nil {
		return state, err
	}
	peer := directPeer(chat, s.User.ID)
	if chat.ID != channel || peer == "" || peer == s.User.ID {
		return state, nil
	}
	member, err := s.client.ChannelMember(s.ctx, chat.ID, peer)
	if errors.Is(err, mattermost.StatusError(http.StatusForbidden)) || errors.Is(err, mattermost.StatusError(http.StatusNotFound)) {
		return state, nil
	}
	if err != nil || member.ID != channel || member.UserID != peer {
		return state, err
	}
	return peerProgress(chat, member), nil
}

func peerProgress(chat mattermost.Channel, member mattermost.Membership) PeerReadState {
	state := PeerReadState{ViewedAt: max(member.LastViewedAt, 0)}
	// A matching nonzero cursor covers the snapshot's root posts. It does
	// not tell us when the peer read the chat, or which replies they saw.
	total, cursor := channelCounts(chat, member)
	if total > 0 && cursor == total && chat.LastPostAt > state.ViewedAt {
		state.ReadThrough = chat.LastPostAt
	}
	return state
}

func (d *Desktop) SupportsAcknowledgements(key string) (bool, error) {
	s, err := d.current(key)
	if err != nil {
		return false, err
	}
	return s.client.SupportsAcknowledgements(s.ctx)
}

func (d *Desktop) SendWithReceipt(key, channel, text string, files []string) (Message, error) {
	s, err := d.current(key)
	if err != nil {
		return Message{}, err
	}
	post, err := s.client.SendWithReceipt(s.ctx, channel, text, files)
	if err != nil {
		return Message{}, err
	}
	return s.message(post), nil
}

func (d *Desktop) Acknowledge(key, id string) (Message, error) {
	s, err := d.current(key)
	if err != nil {
		return Message{}, err
	}
	if err := s.client.Acknowledge(s.ctx, id, s.User.ID); err != nil {
		return Message{}, err
	}
	return d.Message(key, id)
}
