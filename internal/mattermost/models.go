package mattermost

import (
	"encoding/json"
	"strings"
)

type UserProps struct {
	CustomStatus string `json:"customStatus"`
}

type User struct {
	Notify    *NotifyProperties `json:"notify_props,omitempty"`
	Props     *UserProps        `json:"props,omitempty"`
	ID        string            `json:"id"`
	Username  string            `json:"username"`
	Position  string            `json:"position"`
	Email     string            `json:"email"`
	Nickname  string            `json:"nickname"`
	FirstName string            `json:"first_name"`
	LastName  string            `json:"last_name"`
}

func (u User) Label() string {
	for _, label := range []string{strings.TrimSpace(u.FirstName + " " + u.LastName), u.Nickname, u.Username} {
		if label != "" {
			return label
		}
	}
	return "Пользователь"
}

type Team struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	DisplayName string `json:"display_name"`
}

type Channel struct {
	ID          string `json:"id"`
	TeamID      string `json:"team_id"`
	Type        string `json:"type"`
	Name        string `json:"name"`
	DisplayName string `json:"display_name"`
	Header      string `json:"header"`
	LastPostAt  int64  `json:"last_post_at"`
	LastRootAt  int64  `json:"last_root_post_at"`
	TotalCount  int    `json:"total_msg_count"`
	TotalRoots  int    `json:"total_msg_count_root"`
}

type Membership struct {
	ID           string           `json:"channel_id"`
	UserID       string           `json:"user_id"`
	LastViewedAt int64            `json:"last_viewed_at"`
	ReadCount    int              `json:"msg_count"`
	ReadRoots    int              `json:"msg_count_root"`
	MentionCount int              `json:"mention_count"`
	RootMentions *int             `json:"mention_count_root"`
	Notify       NotifyProperties `json:"notify_props"`
}

type NotifyProperties struct {
	Desktop    string `json:"desktop"`
	Sound      string `json:"desktop_sound"`
	MarkUnread string `json:"mark_unread"`
}

type Category struct {
	Type  string   `json:"type"`
	IDs   []string `json:"channel_ids"`
	Muted bool     `json:"muted"`
}

type Post struct {
	ID         string   `json:"id"`
	ChannelID  string   `json:"channel_id"`
	UserID     string   `json:"user_id"`
	RootID     string   `json:"root_id"`
	Message    string   `json:"message"`
	CreateAt   int64    `json:"create_at"`
	UpdateAt   int64    `json:"update_at"`
	EditAt     int64    `json:"edit_at"`
	DeleteAt   int64    `json:"delete_at"`
	ReplyCount int      `json:"reply_count"`
	Type       string   `json:"type"`
	FileIDs    []string `json:"file_ids"`
	Pinned     bool     `json:"is_pinned"`
	Props      struct {
		Attachments []MessageAttachment `json:"attachments"`
		CallEndAt   json.RawMessage     `json:"end_at"`
	} `json:"props"`
	Metadata struct {
		Embeds    []PostEmbed `json:"embeds"`
		Files     []File      `json:"files"`
		Reactions []Reaction  `json:"reactions"`
		Emojis    []Emoji     `json:"emojis"`
		Priority  struct {
			RequestedAck bool `json:"requested_ack"`
		} `json:"priority"`
		Acknowledgements []Acknowledgement `json:"acknowledgements"`
	} `json:"metadata"`
}

type Acknowledgement struct {
	PostID string `json:"post_id"`
	UserID string `json:"user_id"`
}

type File struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
	Size      int64  `json:"size"`
	MimeType  string `json:"mime_type"`
	Extension string `json:"extension"`
}

type PostList struct {
	Order []string        `json:"order"`
	Posts map[string]Post `json:"posts"`
}
