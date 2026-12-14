package deeplink

import (
	"errors"
	"net/url"
	"strings"

	"github.com/ri0n/matterleast/internal/mattermost"
)

type Link struct {
	Scheme string
	Host   string
	Base   string
	Team   string
	Kind   string
	Name   string
}

var errLink = errors.New("Не удалось разобрать ссылку Mattermost")

func Parse(raw string) (Link, error) {
	if len(raw) > 2048 || strings.ContainsAny(raw, " \\\"\r\n\t") {
		return Link{}, errLink
	}
	u, err := mattermost.ParseAddress(raw)
	if err != nil || (u.Scheme != "mattermost" && u.Scheme != "https") {
		return Link{}, errLink
	}
	parts := strings.Split(strings.TrimSuffix(strings.TrimPrefix(u.EscapedPath(), "/"), "/"), "/")
	for i, path := range parts {
		part, err := url.PathUnescape(path)
		if err != nil || !mattermost.ValidName(strings.TrimPrefix(part, "@")) {
			return Link{}, errLink
		}
		parts[i] = part
	}
	if len(parts) < 2 {
		return Link{}, errLink
	}
	kind, name := parts[len(parts)-2], parts[len(parts)-1]
	prefix := parts[:len(parts)-2]
	link := Link{Scheme: u.Scheme, Host: strings.ToLower(u.Host), Kind: kind, Name: name}
	switch kind {
	case "messages", "channels":
		if len(prefix) == 0 || !mattermost.ValidName(prefix[len(prefix)-1]) {
			return Link{}, errLink
		}
		link.Team = prefix[len(prefix)-1]
		prefix = prefix[:len(prefix)-1]
		if kind == "messages" {
			if !strings.HasPrefix(name, "@") && !mattermost.ValidID(name) {
				return Link{}, errLink
			}
		} else if !mattermost.ValidName(name) {
			return Link{}, errLink
		}
	case "pl":
		if !mattermost.ValidID(name) {
			return Link{}, errLink
		}
	default:
		return Link{}, errLink
	}
	if len(prefix) > 0 {
		link.Base = "/" + strings.Join(prefix, "/")
	}
	return link, nil
}

func (l Link) Matches(server string) bool {
	u, err := url.Parse(server)
	if err != nil || (l.Scheme == "https" && u.Scheme != "https") {
		return false
	}
	host := l.Host
	if (u.Scheme == "https" && u.Port() == "") || (u.Scheme == "http" && u.Port() == "") {
		port := ":443"
		if u.Scheme == "http" {
			port = ":80"
		}
		host = strings.TrimSuffix(host, port)
	}
	if !strings.EqualFold(host, u.Host) {
		return false
	}
	return l.Base == u.Path || (l.Kind == "pl" && strings.HasPrefix(l.Base, u.Path+"/") &&
		mattermost.ValidName(strings.TrimPrefix(l.Base, u.Path+"/")))
}

func Argument(args []string) string {
	if len(args) == 2 && args[0] == "--open-link" {
		return args[1]
	}
	if len(args) == 1 {
		if _, err := Parse(args[0]); err == nil || strings.HasPrefix(strings.ToLower(args[0]), "mattermost:") {
			return args[0]
		}
	}
	return ""
}
