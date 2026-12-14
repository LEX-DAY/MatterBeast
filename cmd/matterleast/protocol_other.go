//go:build !windows && !linux

package main

import "errors"

func registerProtocol() error {
	return errors.New("Для ссылок Mattermost используйте установленный пакет приложения")
}
