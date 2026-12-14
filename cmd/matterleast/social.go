package main

import "github.com/ri0n/matterleast/internal/mattermost"

func (d *Desktop) React(key, post, name string, add bool) error {
	s, err := d.current(key)
	if err != nil {
		return err
	}
	return s.client.React(s.ctx, mattermost.Reaction{PostID: post, UserID: s.User.ID, Name: name}, add)
}

func (d *Desktop) Profile(key, id string) (mattermost.User, error) {
	s, err := d.current(key)
	if err != nil {
		return mattermost.User{}, err
	}
	user, err := s.client.Profile(s.ctx, id)
	if err == nil {
		s.cacheUsers([]mattermost.User{user})
	}
	return user, err
}

type MembersPage struct {
	Users []mattermost.User `json:"users"`
	More  bool              `json:"more"`
}

func (d *Desktop) Participants(key, channel string, page int) (MembersPage, error) {
	s, err := d.current(key)
	if err != nil {
		return MembersPage{}, err
	}
	users, err := s.client.Participants(s.ctx, channel, page)
	if err != nil {
		return MembersPage{}, err
	}
	s.cacheUsers(users)
	return MembersPage{users, len(users) >= mattermost.ProfilePage}, nil
}

type ChatFiles struct {
	Files  []mattermost.File `json:"files"`
	Before string            `json:"before"`
}

func (d *Desktop) ChatFiles(key, channel, before string) (ChatFiles, error) {
	s, err := d.current(key)
	if err != nil {
		return ChatFiles{}, err
	}
	var page ChatFiles
	for range 3 {
		posts, err := s.client.AttachmentPage(s.ctx, channel, before)
		if err != nil {
			return ChatFiles{}, err
		}
		for _, id := range posts.Order {
			post, ok := posts.Posts[id]
			if !ok || post.ID != id || post.ChannelID != channel || post.DeleteAt != 0 {
				continue
			}
			for _, file := range orderedPostFiles(post.FileIDs, post.Metadata.Files) {
				if mattermost.ValidID(file.ID) {
					page.Files = append(page.Files, file)
				}
			}
		}
		if len(posts.Order) < mattermost.ProfilePage {
			page.Before = ""
			break
		}
		next := posts.Order[len(posts.Order)-1]
		if !mattermost.ValidID(next) || next == before {
			page.Before = ""
			break
		}
		before, page.Before = next, next
		if len(page.Files) > 0 {
			break
		}
	}
	return page, nil
}
