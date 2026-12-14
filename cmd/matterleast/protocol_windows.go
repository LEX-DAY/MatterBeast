package main

import (
	"os"
	"path/filepath"

	"golang.org/x/sys/windows/registry"
)

func registerProtocol() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe, err = filepath.Abs(exe)
	if err != nil {
		return err
	}
	command := `"` + exe + `" --open-link "%1"`
	const progID = "MatterLeast.Go.URL"
	const capabilities = `Software\MatterLeast.Go\Capabilities`
	for _, entry := range []struct{ path, name, value string }{
		{`Software\Classes\` + progID, "", "MatterLeast"},
		{`Software\Classes\` + progID, "URL Protocol", ""},
		{`Software\Classes\` + progID + `\shell\open\command`, "", command},
		{capabilities, "ApplicationName", "MatterLeast"},
		{capabilities, "ApplicationDescription", "Клиент Mattermost"},
		{capabilities + `\URLAssociations`, "mattermost", progID},
		{`Software\RegisteredApplications`, "MatterLeast", capabilities},
		{`Software\Classes\mattermost`, "", "URL:Mattermost Protocol"},
		{`Software\Classes\mattermost`, "URL Protocol", ""},
		{`Software\Classes\mattermost\shell\open\command`, "", command},
	} {
		if err := setProtocolValue(entry.path, entry.name, entry.value); err != nil {
			return err
		}
	}
	return nil
}

func setProtocolValue(path, name, value string) error {
	key, _, err := registry.CreateKey(registry.CURRENT_USER, path, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()
	return key.SetStringValue(name, value)
}
