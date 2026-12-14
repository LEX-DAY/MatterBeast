package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/ri0n/matterleast/internal/mattermost"
	"github.com/zalando/go-keyring"
)

func TestServerMigrationAndRemoval(t *testing.T) {
	keyring.MockInit()
	user := strings.Repeat("a", 26)
	old := credentials{Server: "https://one.example.org", UserID: user, Token: "first"}
	encoded, err := json.Marshal(old)
	if err != nil {
		t.Fatal(err)
	}
	if err := keyring.Set(credentialService, credentialName, string(encoded)); err != nil {
		t.Fatal(err)
	}
	index, err := accounts()
	if err != nil || !slices.Equal(index.Servers, []string{old.Server}) {
		t.Fatalf("migration failed: %v", err)
	}
	if got, err := keyring.Get(credentialService, accountName(old.Server)); err != nil || got != string(encoded) {
		t.Fatal("lost the original credential")
	}
	second := credentials{Server: "https://two.example.org/base", UserID: user, Token: "second"}
	if err := index.save(second); err != nil {
		t.Fatal(err)
	}
	app := Desktop{}
	if got, err := app.Servers(); err != nil || !slices.Equal(got, []string{second.Server, old.Server}) {
		t.Fatal("expected most recently used server first")
	}
	app.queueLink("two.example.org/base/team/messages/@alex")
	if got, err := app.PendingServer(); err != nil || got != second.Server {
		t.Fatal("pending link did not select registered server")
	}
	app.queueLink("https://two.example.org/team/messages/@alex")
	if got, err := app.PendingServer(); err != nil || got != "" {
		t.Fatal("link outside configured base path matched")
	}
	if err := app.ForgetServer(second.Server); err != nil {
		t.Fatal(err)
	}
	if _, err := keyring.Get(credentialService, accountName(second.Server)); !errors.Is(err, keyring.ErrNotFound) {
		t.Fatal("forgotten credential remains")
	}
	if got, err := app.Servers(); err != nil || !slices.Equal(got, []string{old.Server}) {
		t.Fatal("forgotten server affected other servers")
	}
}

func TestServerSwitchIsolatedAndVerified(t *testing.T) {
	keyring.MockInit()
	releaseHandshake := make(chan struct{})
	newServer := func(id, auth string) *httptest.Server {
		return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/api/v4/users/me":
				if r.Header.Get("Authorization") != "Bearer "+auth {
					t.Error("credential routed to the wrong server")
					w.WriteHeader(http.StatusUnauthorized)
					return
				}
				json.NewEncoder(w).Encode(mattermost.User{ID: id})
			case "/api/v4/websocket":
				<-releaseHandshake
			default:
				t.Error("unexpected route")
				w.WriteHeader(http.StatusNotFound)
			}
		}))
	}
	first := newServer(strings.Repeat("a", 26), "alpha")
	second := newServer(strings.Repeat("b", 26), "beta")
	defer first.Close()
	defer second.Close()
	defer close(releaseHandshake)
	app := Desktop{ctx: context.Background()}
	defer app.stop()
	a, err := app.Login(first.URL, "", "", "", "alpha")
	if err != nil {
		t.Fatal(err)
	}
	b, err := app.Login(second.URL, "", "", "", "beta")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := app.current(a.Key); err == nil {
		t.Fatal("old session key still works")
	}
	if _, err := app.SwitchServer("https://other.example.org"); err == nil || app.active().Key != b.Key {
		t.Fatal("unknown server changed active session")
	}
	reopened, err := app.SwitchServer(first.URL)
	if err != nil || reopened.Key == a.Key || reopened.User.ID != a.User.ID {
		t.Fatal("could not restore the first account")
	}
	if err := app.ForgetServer(first.URL); err == nil {
		t.Fatal("forgot the active server")
	}
	if err := app.Logout(reopened.Key); err != nil {
		t.Fatal(err)
	}
	restored, err := app.Restore()
	if err != nil || restored.Server != b.Server {
		t.Fatal("logout removed the other account")
	}
}

func TestDesktopVersion(t *testing.T) {
	if !regexp.MustCompile(`^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`).MatchString((&Desktop{}).Version()) {
		t.Fatal("expected Wails productVersion to have three numeric components")
	}
}
