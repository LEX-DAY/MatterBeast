package main

import (
	"context"
	"embed"
	"fmt"
	"io/fs"
	"os"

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
		Title: "MatterLeast", Width: 1240, Height: 820, MinWidth: 420, MinHeight: 420,
		BackgroundColour:         options.NewRGB(16, 23, 33),
		AssetServer:              &assetserver.Options{Assets: files, Handler: mediaHandler{app}},
		Bind:                     []interface{}{app},
		Windows:                  &windows.Options{Theme: windows.Dark, DisableWindowIcon: true},
		Mac:                      &mac.Options{OnUrlOpen: app.launchLink},
		DragAndDrop:              &options.DragAndDrop{DisableWebViewDrop: true},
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

func (d *Desktop) launchLink(raw string) {
	d.queueLink(raw)
	d.mu.RLock()
	ctx := d.ctx
	d.mu.RUnlock()
	if ctx != nil {
		runtime.WindowUnminimise(ctx)
		runtime.WindowShow(ctx)
		runtime.EventsEmit(ctx, "desktop:link")
	}
}
