package main

import (
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/ri0n/matterleast/internal/update"
	wails "github.com/wailsapp/wails/v2/pkg/runtime"
)

const platform = runtime.GOOS + "/" + runtime.GOARCH
const updateFilePattern = "matterbeast-update-*.exe"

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

func (d *Desktop) updatePackage(version string) (update.Manifest, string, error) {
	manifest, err := update.Latest(d.ctx)
	if err != nil {
		return update.Manifest{}, "", err
	}
	name := update.Packages[platform]
	if name == "" || manifest.Version != version || !update.IsNewer(version, d.Version()) {
		return update.Manifest{}, "", errors.New("Проверьте наличие обновлений ещё раз")
	}
	return manifest, name, nil
}

func (d *Desktop) DownloadUpdate(version string) (bool, error) {
	manifest, name, err := d.updatePackage(version)
	if err != nil {
		return false, err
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

func (d *Desktop) CanInstallUpdate() bool {
	return update.Packages[platform] != "" && managedUpdateInstall()
}

func (d *Desktop) InstallUpdate(version string) error {
	if !d.CanInstallUpdate() {
		return errors.New("Автоматическая установка доступна для установленного MatterBeast на Windows")
	}
	if !d.updateMu.TryLock() {
		return errors.New("Обновление уже выполняется")
	}
	defer d.updateMu.Unlock()
	manifest, _, err := d.updatePackage(version)
	if err != nil {
		return err
	}
	root, err := os.UserCacheDir()
	if err != nil {
		return errors.New("Не удалось открыть папку загрузки обновлений")
	}
	dir := filepath.Join(root, "MatterBeast", "updates")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return errors.New("Не удалось создать папку загрузки обновлений")
	}
	pruneUpdatePackages(dir, time.Now().Add(-24*time.Hour))
	err = installVerifiedUpdate(dir, func(dst io.Writer) error {
		return manifest.Download(d.ctx, platform, dst)
	}, startUpdateInstaller)
	if err != nil {
		return err
	}
	wails.Quit(d.ctx)
	return nil
}

func installVerifiedUpdate(dir string, download func(io.Writer) error, launch func(string) error) error {
	file, err := os.CreateTemp(dir, updateFilePattern)
	if err != nil {
		return errors.New("Не удалось создать файл обновления")
	}
	path := file.Name()
	launched := false
	defer func() {
		if !launched {
			_ = os.Remove(path)
		}
	}()
	err = download(file)
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return errors.New("Не удалось сохранить обновление")
	}
	if err := launch(path); err != nil {
		return err
	}
	launched = true
	return nil
}

func pruneUpdatePackages(dir string, before time.Time) {
	files, _ := os.ReadDir(dir)
	for _, file := range files {
		if match, _ := filepath.Match(updateFilePattern, file.Name()); !match || !file.Type().IsRegular() {
			continue
		}
		if info, err := file.Info(); err == nil && info.ModTime().Before(before) {
			_ = os.Remove(filepath.Join(dir, file.Name()))
		}
	}
}
