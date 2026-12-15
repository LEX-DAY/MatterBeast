//go:build !windows

package main

import "errors"

func managedUpdateInstall() bool { return false }

func startUpdateInstaller(string) error {
	return errors.New("Автоматическая установка на этой платформе недоступна")
}
