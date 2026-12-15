package main

import (
	"sort"
	"strings"

	"github.com/ri0n/matterleast/internal/mattermost"
)

type Conversation struct {
	StatusNote  string `json:"statusNote,omitempty"`
	ID          string `json:"id"`
	Title       string `json:"title"`
	Subtitle    string `json:"subtitle"`
	Avatar      string `json:"avatar"`
	Peer        string `json:"peer"`
	Kind        string `json:"kind"`
	At          int64  `json:"at"`
	ReadAt      int64  `json:"readAt"`
	Unread      int    `json:"unread"`
	UnreadKnown bool   `json:"unreadKnown"`
	Notify      string `json:"notify"`
	Silent      bool   `json:"silent"`
	Favorite    bool   `json:"favorite"`
	ServerMuted bool   `json:"serverMuted"`
}

func (d *Desktop) Conversations(key string) ([]Conversation, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	channels, err := s.client.Channels(s.ctx)
	if err != nil {
		return nil, err
	}
	var ids []string
	for _, channel := range channels {
		if id := directPeer(channel, s.User.ID); id != "" {
			ids = append(ids, id)
		}
	}
	s.loadUsers(ids)
	members := make(map[string]mattermost.Membership)
	memberships, memberErr := s.client.Memberships(s.ctx)
	if memberErr == nil {
		for _, member := range memberships {
			members[member.ID] = member
		}
	}
	favorites := make(map[string]bool)
	muted := make(map[string]bool)
	profile := s.notificationProfile()
	for _, team := range s.listTeams() {
		categories, err := s.client.Categories(s.ctx, team.ID)
		if err != nil {
			continue
		}
		for _, category := range categories {
			for _, id := range category.IDs {
				favorites[id] = favorites[id] || category.Type == "favorites"
				muted[id] = muted[id] || category.Muted
			}
		}
	}
	rows := make([]Conversation, 0, len(channels))
	for _, channel := range channels {
		if mattermost.ValidID(channel.ID) {
			row := s.conversation(channel, members, favorites)
			row.ServerMuted = muted[channel.ID]
			row.Notify, row.Silent = "none", true
			if member, ok := members[channel.ID]; ok {
				row.ServerMuted = row.ServerMuted || member.Notify.MarkUnread == "mention"
				row.Notify, row.Silent = channelNotifications(profile, member.Notify, row.ServerMuted)
			}
			rows = append(rows, row)
		}
	}
	sort.SliceStable(rows, func(i, j int) bool {
		if rows[i].Favorite != rows[j].Favorite {
			return rows[i].Favorite
		}
		if rows[i].At != rows[j].At {
			return rows[i].At > rows[j].At
		}
		return rows[i].Title < rows[j].Title
	})
	return rows, nil
}

func (s *session) conversation(channel mattermost.Channel, members map[string]mattermost.Membership, favorites map[string]bool) Conversation {
	item := Conversation{ID: channel.ID, Title: channel.DisplayName, Kind: channel.Type,
		At: channel.LastPostAt, ReadAt: channel.LastRootAt, Favorite: favorites[channel.ID], Subtitle: "Канал"}
	if item.ReadAt == 0 {
		item.ReadAt = item.At
	}
	if channel.Header != "" {
		item.Subtitle = channel.Header
	} else if channel.TeamID != "" {
		for _, team := range s.listTeams() {
			if team.ID == channel.TeamID {
				item.Subtitle = team.DisplayName
				break
			}
		}
	}
	switch channel.Type {
	case "D":
		item.Title, item.Subtitle = "Личный чат", "Личные сообщения"
		if id := directPeer(channel, s.User.ID); id != "" {
			item.Peer = id
			if members == nil {
				s.loadUsers([]string{id})
			}
			if user, ok := s.profile(id); ok {
				item.Title, item.Avatar = user.Label(), user.ID
				if user.Props != nil {
					item.StatusNote = user.Props.CustomStatus
				}
				if user.Username != "" {
					item.Subtitle = "@" + user.Username
				}
			}
		}
	case "G":
		item.Subtitle = "Групповой чат"
	}
	if item.Title == "" {
		item.Title = channel.Name
	}
	if member, ok := members[channel.ID]; ok {
		item.UnreadKnown = true
		total, cursor := channelCounts(channel, member)
		item.Unread = max(total-cursor, 0)
		if member.Notify.MarkUnread == "mention" {
			mentions := member.MentionCount
			if member.RootMentions != nil {
				mentions = *member.RootMentions
			} else {
				item.ReadAt = item.At
			}
			item.Unread = max(mentions, 0)
		}
	}
	return item
}

func channelCounts(channel mattermost.Channel, member mattermost.Membership) (int, int) {
	if channel.TotalRoots > 0 {
		return channel.TotalRoots, member.ReadRoots
	}
	return channel.TotalCount, member.ReadCount
}

func directPeer(channel mattermost.Channel, me string) string {
	if first, second, ok := strings.Cut(channel.Name, "__"); channel.Type == "D" && ok {
		if first == me && mattermost.ValidID(second) {
			return second
		}
		if second == me && mattermost.ValidID(first) {
			return first
		}
	}
	return ""
}

func (d *Desktop) SearchPeople(key, query string) ([]mattermost.User, error) {
	s, err := d.current(key)
	if err != nil {
		return nil, err
	}
	users, err := s.client.FindPeople(s.ctx, strings.TrimPrefix(strings.TrimSpace(query), "@"))
	if err == nil {
		s.cacheUsers(users)
	}
	return users, err
}

func (d *Desktop) Direct(key, id string) (Conversation, error) {
	s, err := d.current(key)
	if err != nil {
		return Conversation{}, err
	}
	if id == s.User.ID {
		return Conversation{}, mattermost.StatusError(400)
	}
	channel, err := s.client.Direct(s.ctx, s.User.ID, id)
	if err != nil {
		return Conversation{}, err
	}
	return s.conversation(channel, nil, nil), nil
}

func (d *Desktop) MarkRead(key, channel string) error {
	s, err := d.current(key)
	if err != nil {
		return err
	}
	return s.client.View(s.ctx, channel)
}

func (s *session) listTeams() []mattermost.Team {
	s.mu.Lock()
	teams := s.teams
	s.mu.Unlock()
	if teams != nil {
		return teams
	}
	teams, err := s.client.Teams(s.ctx)
	if err != nil {
		return nil
	}
	if teams == nil {
		teams = []mattermost.Team{}
	}
	s.mu.Lock()
	s.teams = teams
	s.mu.Unlock()
	return teams
}

func (s *session) cacheUsers(users []mattermost.User) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, user := range users {
		if mattermost.ValidID(user.ID) {
			s.profiles[user.ID] = user
		}
	}
}

func (s *session) profile(id string) (mattermost.User, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	user, ok := s.profiles[id]
	return user, ok
}

func (s *session) loadUsers(ids []string) {
	seen := make(map[string]bool)
	var missing []string
	for _, id := range ids {
		if seen[id] || !mattermost.ValidID(id) {
			continue
		}
		seen[id] = true
		if _, ok := s.profile(id); !ok {
			missing = append(missing, id)
		}
	}
	for len(missing) > 0 {
		batch := min(len(missing), 100)
		users, err := s.client.Users(s.ctx, missing[:batch])
		if err != nil {
			return
		}
		s.cacheUsers(users)
		missing = missing[batch:]
	}
}
