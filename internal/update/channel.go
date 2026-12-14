package update

import (
	"context"
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
)

// Public release origin only. Mattermost accounts and their credentials are never used here.
const releases = "https://github.com/LEX-DAY/MatterBeast/releases/"
const publicKey = "aLLoccUFt+RwSxJA5shMzcysvDxbf5pjP6rSW1sQc4E="

var unavailable = errors.New("Не удалось получить обновление. Проверьте подключение и повторите позже")

func get(ctx context.Context, path string) (io.ReadCloser, error) {
	client := http.Client{CheckRedirect: func(req *http.Request, via []*http.Request) error {
		host := req.URL.Hostname()
		if len(via) > 4 || req.URL.Scheme != "https" || (host != "github.com" && !strings.HasSuffix(host, ".githubusercontent.com")) {
			return unavailable
		}
		return nil
	}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, releases+path, nil)
	if err != nil {
		return nil, unavailable
	}
	req.Header.Set("User-Agent", "MatterBeast-Updater")
	resp, err := client.Do(req)
	if err != nil {
		return nil, unavailable
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, unavailable
	}
	return resp.Body, nil
}

func Latest(ctx context.Context) (Manifest, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	body, err := get(ctx, "latest/download/stable.json")
	if err != nil {
		return Manifest{}, err
	}
	defer body.Close()
	data, err := io.ReadAll(io.LimitReader(body, 32<<10))
	if err != nil {
		return Manifest{}, unavailable
	}
	key, err := base64.StdEncoding.DecodeString(publicKey)
	if err != nil {
		return Manifest{}, err
	}
	return Verify(data, key)
}

func (m Manifest) Download(ctx context.Context, platform string, dst io.Writer) error {
	if err := m.Validate(); err != nil {
		return err
	}
	name, ok := Packages[platform]
	if !ok {
		return errors.New("Нет пакета для этой платформы")
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	body, err := get(ctx, "download/v"+m.Version+"/"+name)
	if err != nil {
		return err
	}
	defer body.Close()
	return CopyPackage(dst, body, m.SHA256[name])
}
