package main

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/ri0n/matterleast/internal/update"
	wails "github.com/wailsapp/wails/v2/pkg/runtime"
)

const platform = runtime.GOOS + "/" + runtime.GOARCH

func (d *Desktop) CheckUpdate() (string, error) {
	manifest, err := update.Latest(d.ctx)
	if err != nil {
		return "", err
	}
	if !update.IsNewer(manifest.Version, d.Version()) {
		return "", nil
	}
	if update.Packages[platform] == "" {
		return "", errors.New("Нет пакета для этой платформы")
	}
	return manifest.Version, nil
}

func (d *Desktop) DownloadUpdate(version string) (bool, error) {
	manifest, err := update.Latest(d.ctx)
	if err != nil {
		return false, err
	}
	name := update.Packages[platform]
	if name == "" || manifest.Version != version || !update.IsNewer(version, d.Version()) {
		return false, errors.New("Проверьте наличие обновлений ещё раз")
	}
	path, err := wails.SaveFileDialog(d.ctx, wails.SaveDialogOptions{Title: "Сохранить обновление MatterBeast", DefaultFilename: name})
	if err != nil {
		return false, errors.New("Не удалось выбрать место для сохранения")
	}
	if path == "" {
		return false, nil
	}
	if !strings.EqualFold(filepath.Ext(name), filepath.Ext(path)) {
		return false, errors.New("Сохраните исходное расширение файла")
	}
	file, err := os.CreateTemp(filepath.Dir(path), ".matterbeast-*")
	if err != nil {
		return false, errors.New("Не удалось создать файл в выбранной папке")
	}
	defer os.Remove(file.Name())
	err = manifest.Download(d.ctx, platform, file)
	closeErr := file.Close()
	if err != nil {
		return false, err
	}
	if closeErr != nil || os.Rename(file.Name(), path) != nil {
		return false, errors.New("Не удалось сохранить обновление")
	}
	return true, nil
}
