package mattermost

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const responseLimit = 32 << 20

var identifier = regexp.MustCompile(`^[a-z0-9]{26}$`)
var name = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,128}$`)

func ValidID(s string) bool   { return identifier.MatchString(s) }
func ValidName(s string) bool { return name.MatchString(s) && s != "." && s != ".." }

type Client struct {
	base  *url.URL
	http  *http.Client
	token string
}

func ParseAddress(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || len(raw) > 4096 || u.Hostname() == "" || u.User != nil ||
		strings.HasSuffix(u.Host, ":") || strings.ContainsAny(raw, "\r\n\t\\\" ") {
		return nil, errors.New("Проверьте адрес")
	}
	if port := u.Port(); port != "" {
		if number, err := strconv.ParseUint(port, 10, 16); err != nil || number == 0 {
			return nil, errors.New("Проверьте порт сервера")
		}
	}
	return u, nil
}

func New(server, token string) (*Client, error) {
	u, err := ParseAddress(server)
	if err != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" ||
		(u.Scheme != "https" && !(u.Scheme == "http" && isLoopback(u.Hostname()))) {
		return nil, errors.New("Укажите адрес сервера HTTPS")
	}
	for _, part := range strings.Split(strings.Trim(u.Path, "/"), "/") {
		if part != "" && !ValidName(part) {
			return nil, errors.New("Проверьте путь в адресе сервера")
		}
	}
	if strings.Contains(u.Path, "//") {
		return nil, errors.New("Проверьте путь в адресе сервера")
	}
	u.Path = strings.TrimRight(u.Path, "/")
	u.Host = strings.ToLower(u.Host)
	if (u.Scheme == "https" && u.Port() == "443") || (u.Scheme == "http" && u.Port() == "80") {
		u.Host = strings.TrimSuffix(u.Host, ":"+u.Port())
	}
	return &Client{
		base: u, token: token,
		http: &http.Client{Timeout: 25 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		}},
	}, nil
}

func isLoopback(host string) bool {
	return host == "127.0.0.1" || host == "::1" || strings.EqualFold(host, "localhost")
}

func (c *Client) Server() string { return c.base.String() }
func (c *Client) Token() string  { return c.token }

func (c *Client) endpoint(path string, query url.Values) string {
	u := *c.base
	u.Path += path
	u.RawQuery = query.Encode()
	return u.String()
}

type StatusError int

func (e StatusError) Error() string {
	switch e {
	case 401:
		return "Сеанс истёк или данные для входа неверны"
	case 403:
		return "Сервер отклонил запрос. Проверьте права доступа"
	case 404:
		return "Объект не найден или недоступен"
	case 429:
		return "Слишком много запросов. Повторите попытку позже"
	default:
		return fmt.Sprintf("Сервер вернул ошибку HTTP %d", e)
	}
}

func (c *Client) request(ctx context.Context, method, path string, query url.Values, body io.Reader, contentType string) (*http.Response, error) {
	return c.requestAt(ctx, method, "/api/v4"+path, query, body, contentType)
}

func (c *Client) requestAt(ctx context.Context, method, path string, query url.Values, body io.Reader, contentType string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, c.endpoint(path, query), body)
	if err != nil {
		return nil, errors.New("Не удалось подготовить запрос")
	}
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, errors.New("Не удалось связаться с сервером. Проверьте подключение и сертификат")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		resp.Body.Close()
		return nil, StatusError(resp.StatusCode)
	}
	return resp, nil
}

func (c *Client) json(ctx context.Context, method, path string, query url.Values, input, output any) (http.Header, error) {
	var body io.Reader
	if input != nil {
		data, err := json.Marshal(input)
		if err != nil {
			return nil, errors.New("Не удалось подготовить данные")
		}
		body = bytes.NewReader(data)
	}
	resp, err := c.request(ctx, method, path, query, body, "application/json")
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if output != nil {
		err = json.NewDecoder(io.LimitReader(resp.Body, responseLimit)).Decode(output)
		if err != nil {
			return nil, errors.New("Сервер вернул данные в неожиданном формате")
		}
	}
	return resp.Header, nil
}

func (c *Client) Login(ctx context.Context, login, password, code string) (User, error) {
	var user User
	headers, err := c.json(ctx, http.MethodPost, "/users/login", nil, map[string]string{
		"login_id": login, "password": password, "token": code,
	}, &user)
	if err != nil {
		return user, err
	}
	c.token = headers.Get("Token")
	if c.token == "" || !ValidID(user.ID) {
		return User{}, errors.New("Сервер не выдал сеанс Mattermost")
	}
	return user, nil
}

func (c *Client) Me(ctx context.Context) (User, error) {
	var value User
	_, err := c.json(ctx, http.MethodGet, "/users/me", nil, nil, &value)
	return value, err
}

func (c *Client) Teams(ctx context.Context) ([]Team, error) {
	var value []Team
	_, err := c.json(ctx, http.MethodGet, "/users/me/teams", nil, nil, &value)
	return value, err
}

func (c *Client) Logout(ctx context.Context) error {
	_, err := c.json(ctx, http.MethodPost, "/users/logout", nil, nil, nil)
	return err
}
