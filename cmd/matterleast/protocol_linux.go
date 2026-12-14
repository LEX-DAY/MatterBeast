package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func registerProtocol() error {
	const desktopID = "io.github.Ri0n.MatterLeast.Go.desktop"
	mime, err := exec.LookPath("xdg-mime")
	if err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if strings.ContainsAny(exe, "\r\n") || !filepath.IsAbs(exe) {
		return errors.New("некорректный путь к приложению")
	}
	data := os.Getenv("XDG_DATA_HOME")
	if !filepath.IsAbs(data) {
		home, err := os.UserHomeDir()
		if err != nil {
			return err
		}
		data = filepath.Join(home, ".local", "share")
	}
	applications := filepath.Join(data, "applications")
	if err := os.MkdirAll(applications, 0o755); err != nil {
		return err
	}
	file, err := os.CreateTemp(applications, ".matterleast-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	quote := strings.NewReplacer(`\`, `\\\\`, `"`, `\\"`, "`", "\\\\`", "$", `\\$`, "%", "%%")
	desktop := "[Desktop Entry]\nType=Application\nName=MatterBeast\nTerminal=false\nCategories=Network;InstantMessaging;\n" +
		"Exec=\"" + quote.Replace(exe) + "\" --open-link %u\nMimeType=x-scheme-handler/mattermost;\n"
	_, err = file.WriteString(desktop)
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err := os.Rename(file.Name(), filepath.Join(applications, desktopID)); err != nil {
		return err
	}
	return exec.Command(mime, "default", desktopID, "x-scheme-handler/mattermost").Run()
}
