package mattermost

import (
	"bytes"
	"context"
	"errors"
	"image/gif"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

const (
	MediaPage = 60
	MaxMedia  = 10 << 20
)

type Emoji struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func validEmojiName(name string) bool {
	if len(name) == 0 || len(name) > 64 {
		return false
	}
	for _, c := range name {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' ||
			c >= '0' && c <= '9' || c == '_' || c == '-' || c == '+') {
			return false
		}
	}
	return true
}

func (c *Client) Emojis(ctx context.Context, term string, page int) ([]Emoji, error) {
	term = strings.Trim(strings.TrimSpace(term), ":")
	if page < 0 || page > 10000 || len(term) > 128 {
		return nil, errors.New("Сократите запрос")
	}
	var result []Emoji
	path := "/emoji"
	query := url.Values{"page": {strconv.Itoa(page)}, "per_page": {strconv.Itoa(MediaPage)}, "sort": {"name"}}
	method := http.MethodGet
	var input any
	if term != "" {
		path += "/search"
		query = nil
		method = http.MethodPost
		input = map[string]string{"term": term}
	}
	_, err := c.json(ctx, method, path, query, input, &result)
	if err != nil {
		return nil, err
	}
	emojis := result[:0]
	for _, emoji := range result {
		if ValidID(emoji.ID) && validEmojiName(emoji.Name) {
			emojis = append(emojis, emoji)
		}
	}
	return emojis, nil
}

func (c *Client) SearchMedia(ctx context.Context, teamID, kind, query string, page int) ([]File, error) {
	extension, mime := "gif", "image/gif"
	switch kind {
	case "gif":
	case "sticker":
		extension, mime = "webp", "image/webp"
	default:
		return nil, errors.New("Неизвестный тип вложения")
	}
	query = strings.TrimSpace(query)
	if len(query) > 256 || page < 0 || page > 10000 {
		return nil, errors.New("Сократите запрос")
	}
	input := map[string]any{
		"terms": strings.TrimSpace(query + " ext:" + extension), "is_or_search": false, "page": page, "per_page": MediaPage,
	}
	var result struct {
		Order []string        `json:"order"`
		Files map[string]File `json:"file_infos"`
	}
	path := "/files/search"
	if teamID != "" {
		if !ValidID(teamID) {
			return nil, errInvalid
		}
		path = "/teams/" + teamID + path
	}
	if _, err := c.json(ctx, http.MethodPost, path, nil, input, &result); err != nil {
		return nil, err
	}
	files := make([]File, 0, min(len(result.Order), MediaPage))
	for _, id := range result.Order {
		file := result.Files[id]
		if ValidID(file.ID) && strings.EqualFold(file.Extension, extension) &&
			(file.MimeType == mime || file.MimeType == "" || file.MimeType == "application/octet-stream") {
			files = append(files, file)
		}
	}
	return files, nil
}

func RasterExtension(kind string) string {
	switch kind {
	case "image/png":
		return "png"
	case "image/jpeg":
		return "jpg"
	case "image/gif":
		return "gif"
	case "image/webp":
		return "webp"
	default:
		return ""
	}
}

func (c *Client) EmojiImage(ctx context.Context, id string) ([]byte, string, error) {
	if !ValidID(id) {
		return nil, "", errInvalid
	}
	return c.raster(ctx, "/emoji/"+id+"/image", 2<<20)
}

func (c *Client) FilePreview(ctx context.Context, id string) ([]byte, string, error) {
	if !ValidID(id) {
		return nil, "", errInvalid
	}
	data, kind, err := c.raster(ctx, "/files/"+id+"/preview", MaxMedia)
	if errors.Is(err, StatusError(http.StatusNotFound)) {
		return c.FileImage(ctx, id, false)
	}
	return data, kind, err
}

func (c *Client) FileImage(ctx context.Context, id string, thumbnail bool) ([]byte, string, error) {
	if !ValidID(id) {
		return nil, "", errInvalid
	}
	path := "/files/" + id
	if !thumbnail {
		return c.raster(ctx, path, MaxUpload)
	}
	data, kind, err := c.raster(ctx, path+"/thumbnail", 2<<20)
	if errors.Is(err, StatusError(http.StatusNotFound)) {
		data, kind, err = c.raster(ctx, path, MaxMedia)
	}
	if err != nil || kind != "image/gif" {
		return data, kind, err
	}
	return gifPreview(data)
}

func gifPreview(data []byte) ([]byte, string, error) {
	const maxPreviewPixels = 16_000_000
	bounds, err := gif.DecodeConfig(bytes.NewReader(data))
	if err != nil || int64(bounds.Width)*int64(bounds.Height) > maxPreviewPixels {
		return nil, "", errors.New("Не удалось создать миниатюру GIF")
	}
	frame, err := gif.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, "", errors.New("Не удалось прочитать первый кадр GIF")
	}
	var preview bytes.Buffer
	if err := png.Encode(&preview, frame); err != nil {
		return nil, "", errors.New("Не удалось создать миниатюру GIF")
	}
	return preview.Bytes(), "image/png", nil
}

func (c *Client) raster(ctx context.Context, path string, limit int64) ([]byte, string, error) {
	resp, err := c.request(ctx, http.MethodGet, path, nil, nil, "")
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || int64(len(data)) > limit {
		return nil, "", errors.New("Не удалось загрузить изображение")
	}
	kind := http.DetectContentType(data)
	if RasterExtension(kind) == "" {
		return nil, "", errors.New("Неподдерживаемый формат изображения")
	}
	return data, kind, nil
}
