package mattermost

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

type Reaction struct {
	PostID string `json:"post_id"`
	UserID string `json:"user_id"`
	Name   string `json:"emoji_name"`
}

func (c *Client) React(ctx context.Context, r Reaction, add bool) error {
	if !ValidID(r.PostID) || !ValidID(r.UserID) || !validEmojiName(r.Name) {
		return errInvalid
	}
	if add {
		_, err := c.json(ctx, http.MethodPost, "/reactions", nil, r, nil)
		return err
	}
	_, err := c.json(ctx, http.MethodDelete, "/users/"+r.UserID+"/posts/"+r.PostID+"/reactions/"+r.Name, nil, nil, nil)
	return err
}

func (c *Client) Profile(ctx context.Context, id string) (User, error) {
	var user User
	if !ValidID(id) {
		return user, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/users/"+id, nil, nil, &user)
	if err == nil && user.ID != id {
		return User{}, errInvalid
	}
	return user, err
}

const ProfilePage = 60

func (c *Client) Participants(ctx context.Context, channel string, page int) ([]User, error) {
	if !ValidID(channel) || page < 0 || page > 10000 {
		return nil, errInvalid
	}
	var users []User
	query := url.Values{"in_channel": {channel}, "page": {strconv.Itoa(page)}, "per_page": {strconv.Itoa(ProfilePage)}}
	_, err := c.json(ctx, http.MethodGet, "/users", query, nil, &users)
	return users, err
}

// Read the uncollapsed stream so that files in replies are included too.
func (c *Client) AttachmentPage(ctx context.Context, channel, before string) (PostList, error) {
	var posts PostList
	if !ValidID(channel) || before != "" && !ValidID(before) {
		return posts, errInvalid
	}
	query := url.Values{"per_page": {strconv.Itoa(ProfilePage)}, "collapsedThreads": {"false"}}
	if before != "" {
		query.Set("before", before)
	}
	_, err := c.json(ctx, http.MethodGet, "/channels/"+channel+"/posts", query, nil, &posts)
	return posts, err
}

var latin = strings.NewReplacer(
	"а", "a", "б", "b", "в", "v", "г", "g", "д", "d", "е", "e", "ё", "e", "ж", "zh", "з", "z", "и", "i", "й", "y",
	"к", "k", "л", "l", "м", "m", "н", "n", "о", "o", "п", "p", "р", "r", "с", "s", "т", "t", "у", "u", "ф", "f",
	"х", "kh", "ц", "ts", "ч", "ch", "ш", "sh", "щ", "shch", "ъ", "", "ы", "y", "ь", "", "э", "e", "ю", "yu", "я", "ya",
	"і", "i", "ў", "u", "ї", "yi", "є", "ye", "ґ", "g",
)

func (c *Client) FindPeople(ctx context.Context, term string) ([]User, error) {
	users, err := c.SearchUsers(ctx, term)
	if err != nil {
		return nil, err
	}
	lower := strings.ToLower(term)
	alt := strings.TrimSpace(latin.Replace(lower))
	if alt == "" || alt == lower {
		return users, nil
	}
	extra, err := c.SearchUsers(ctx, alt)
	if err != nil && len(users) == 0 {
		return nil, err
	}
	seen := make(map[string]bool)
	result := make([]User, 0, len(users)+len(extra))
	for _, user := range append(users, extra...) {
		if ValidID(user.ID) && !seen[user.ID] {
			seen[user.ID] = true
			result = append(result, user)
		}
	}
	return result, nil
}
