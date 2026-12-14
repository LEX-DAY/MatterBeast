package mattermost

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"path/filepath"
)

const MaxUpload = 50 << 20

func (c *Client) Upload(ctx context.Context, channel, filename string, src io.Reader) (File, error) {
	var file File
	if !ValidID(channel) {
		return file, errInvalid
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	if err := writer.WriteField("channel_id", channel); err != nil {
		return file, err
	}
	part, err := writer.CreateFormFile("files", filepath.Base(filename))
	if err != nil {
		return file, errors.New("Не удалось подготовить вложение")
	}
	n, err := io.Copy(part, io.LimitReader(src, MaxUpload+1))
	if err != nil || n > MaxUpload {
		return file, errors.New("Не удалось прочитать вложение размером до 50 МБ")
	}
	if err := writer.Close(); err != nil {
		return file, err
	}
	resp, err := c.request(ctx, http.MethodPost, "/files", nil, &body, writer.FormDataContentType())
	if err != nil {
		return file, err
	}
	defer resp.Body.Close()
	var result struct {
		Files []File `json:"file_infos"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&result) != nil ||
		len(result.Files) != 1 || !ValidID(result.Files[0].ID) {
		return file, errors.New("Сервер не подтвердил загрузку вложения")
	}
	return result.Files[0], nil
}

func (c *Client) FileInfo(ctx context.Context, id string) (File, error) {
	var file File
	if !ValidID(id) {
		return file, errInvalid
	}
	_, err := c.json(ctx, http.MethodGet, "/files/"+id+"/info", nil, nil, &file)
	return file, err
}

func (c *Client) PostFiles(ctx context.Context, id string) ([]File, error) {
	if !ValidID(id) {
		return nil, errInvalid
	}
	var files []File
	_, err := c.json(ctx, http.MethodGet, "/posts/"+id+"/files/info", nil, nil, &files)
	return files, err
}

func (c *Client) Download(ctx context.Context, id string, dst io.Writer) error {
	if !ValidID(id) {
		return errInvalid
	}
	resp, err := c.request(ctx, http.MethodGet, "/files/"+id, nil, nil, "")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, err = io.Copy(dst, resp.Body)
	return err
}

func (c *Client) Avatar(ctx context.Context, id string) ([]byte, string, error) {
	if !ValidID(id) {
		return nil, "", errInvalid
	}
	return c.raster(ctx, "/users/"+id+"/image", 2<<20)
}
