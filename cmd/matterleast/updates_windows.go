package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"golang.org/x/sys/windows/registry"
)

const uninstallRegistryKey = `Software\Microsoft\Windows\CurrentVersion\Uninstall\MatterLeast.Go`

func managedUpdateInstall() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	key, err := registry.OpenKey(registry.CURRENT_USER, uninstallRegistryKey, registry.QUERY_VALUE|registry.WOW64_64KEY)
	if err != nil {
		return false
	}
	defer key.Close()
	registered, _, err := key.GetStringValue("DisplayIcon")
	return err == nil && filepath.IsAbs(registered) && strings.EqualFold(filepath.Clean(exe), filepath.Clean(registered))
}

func startUpdateInstaller(path string) error {
	if !managedUpdateInstall() {
		return errors.New("Установка MatterBeast изменилась. Проверьте обновления ещё раз")
	}
	installer := exec.Command(path, "/S", "/WAITPID="+strconv.Itoa(os.Getpid()))
	installer.Dir = filepath.Dir(path)
	if err := installer.Start(); err != nil {
		return errors.New("Не удалось запустить установщик MatterBeast")
	}
	_ = installer.Process.Release()
	return nil
}
