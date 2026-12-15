package mattermost

import "encoding/json"

type MessageAttachment struct {
	Fallback  string `json:"fallback"`
	Pretext   string `json:"pretext"`
	Author    string `json:"author_name"`
	Title     string `json:"title"`
	TitleLink string `json:"title_link"`
	Text      string `json:"text"`
	Fields    []struct {
		Title string `json:"title"`
		Value any    `json:"value"`
	} `json:"fields"`
}

type PostEmbed struct {
	Type string          `json:"type"`
	Data json.RawMessage `json:"data"`
}
