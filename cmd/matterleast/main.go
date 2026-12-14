package main

import (
	"context"
	"embed"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/ri0n/matterleast/internal/deeplink"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed frontend
var frontend embed.FS

// Preserve the existing WebView profile (appearance, drafts and local preferences).
func webviewDataPath() string {
	if root := os.Getenv("APPDATA"); filepath.IsAbs(root) {
		return filepath.Join(root, "MatterLeast.exe")
	}
	return ""
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--register-protocol" {
		if err := registerProtocol(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}

	files, err := fs.Sub(frontend, "frontend")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	app := &Desktop{}
	app.queueLink(deeplink.Argument(os.Args[1:]))
	err = wails.Run(&options.App{
		Title: "MatterBeast", Width: 1240, Height: 820, MinWidth: 420, MinHeight: 420,
		BackgroundColour:         options.NewRGB(16, 23, 33),
		AssetServer:              &assetserver.Options{Assets: files, Handler: mediaHandler{app}},
		Bind:                     []interface{}{app},
		Windows:                  &windows.Options{Theme: windows.Dark, WebviewUserDataPath: webviewDataPath()},
		Mac:                      &mac.Options{OnUrlOpen: app.launchLink},
		EnableDefaultContextMenu: true,
		OnStartup:                app.start,
		OnShutdown:               func(context.Context) { app.stop() },
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: "a47d9fe3-d6af-4499-b0d5-e68c2c8a9b50",
			OnSecondInstanceLaunch: func(data options.SecondInstanceData) {
				app.launchLink(deeplink.Argument(data.Args))
			},
		},
	})
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func showWindow(ctx context.Context) {
	if runtime.WindowIsMinimised(ctx) {
		runtime.WindowUnminimise(ctx)
	}
	runtime.WindowShow(ctx)
}

func (d *Desktop) launchLink(raw string) {
	d.queueLink(raw)
	d.mu.RLock()
	ctx := d.ctx
	d.mu.RUnlock()
	if ctx != nil {
		showWindow(ctx)
		runtime.EventsEmit(ctx, "desktop:link")
	}
}
