package deeplink

import (
	"strings"
	"testing"
)

func TestParseAndMatch(t *testing.T) {
	post := strings.Repeat("a", 26)
	for _, tc := range []struct {
		name, raw, server, kind, target string
		match                           bool
	}{
		{"direct", "mattermost://chat.example.org/team/messages/@alex.d", "https://chat.example.org", "messages", "@alex.d", true},
		{"web", "https://chat.example.org/team/messages/@alex", "https://chat.example.org", "messages", "@alex", true},
		{"bare", "chat.example.org:8443/mm/team/channels/general", "https://chat.example.org:8443/mm", "channels", "general", true},
		{"encoded direct with base", "mattermost://CHAT.EXAMPLE.ORG:443/mm/team/messages/%40alex.d", "https://chat.example.org/mm", "messages", "@alex.d", true},
		{"named channel", "mattermost://chat.example.org/team/channels/town-square", "https://chat.example.org", "channels", "town-square", true},
		{"subdirectory permalink", "mattermost://chat.example.org/mm/team/pl/" + post, "https://chat.example.org/mm", "pl", post, true},
		{"wrong host", "mattermost://chat.example.org.bad.test/team/messages/@alex", "https://chat.example.org", "messages", "@alex", false},
		{"wrong port", "mattermost://chat.example.org:8443/team/messages/@alex", "https://chat.example.org", "messages", "@alex", false},
		{"wrong base path", "mattermost://chat.example.org/other/team/messages/@alex", "https://chat.example.org/mm", "messages", "@alex", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			link, err := Parse(tc.raw)
			if err != nil {
				t.Fatal(err)
			}
			if link.Kind != tc.kind || link.Name != tc.target || link.Matches(tc.server) != tc.match {
				t.Errorf("parsed %+v, match=%v", link, link.Matches(tc.server))
			}
		})
	}
}

func TestRejectMalformedLinks(t *testing.T) {
	for _, raw := range []string{
		"http://chat.example.org/team/messages/@alex",
		"file://chat.example.org/team/messages/@alex",
		"chat.example.org:70000/team/messages/@alex",
		"mattermost://spoof@chat.example.org/team/messages/@alex",
		"mattermost://chat.example.org/team/messages/@alex%2fother",
		"mattermost://chat.example.org/team/messages/@..",
		"mattermost://chat.example.org/team//messages/@alex",
		"mattermost://chat.example.org/../team/channels/main",
		"mattermost://chat.example.org/team/messages/alex",
		"mattermost://chat.example.org/team/messages/@alex\" --register-protocol",
		"mattermost://chat.example.org/team/users/@alex",
	} {
		if _, err := Parse(raw); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}

func TestArgument(t *testing.T) {
	raw := "mattermost://chat.example.org/team/messages/@alex"
	for _, args := range [][]string{{raw}, {"--open-link", raw}} {
		if got := Argument(args); got != raw {
			t.Fatalf("Argument(%v) = %q", args, got)
		}
	}
	if got := Argument([]string{"--open-link", raw, "--register-protocol"}); got != "" {
		t.Fatalf("unexpected URL with extra arguments: %q", got)
	}
}
