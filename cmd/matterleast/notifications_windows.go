package main

import (
	"context"
	"html"
	"os"
	"path/filepath"
	goruntime "runtime"

	"git.sr.ht/~jackmordaunt/go-toast/v2/wintoast"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const toastApp = "MatterBeast"

func initNotifications(ctx context.Context, open func(string)) (notifyFunc, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	data := wintoast.AppData{AppID: toastApp, GUID: "{29E840C2-F519-48AD-8E37-81F0A6B36F81}", IconPath: filepath.Join(filepath.Dir(exe), "logo.png")}
	if err := wintoast.SetAppData(data); err != nil {
		return nil, err
	}
	wintoast.SetActivationCallback(func(app, id string, _ []wintoast.UserData) {
		if app == toastApp && ctx.Err() == nil {
			open(id)
		}
	})
	// WinRT registration and delivery must use the same COM apartment.
	queue := make(chan string)
	result := make(chan error, 1)
	go func() {
		goruntime.LockOSThread()
		for {
			select {
			case raw := <-queue:
				result <- wintoast.Push(toastApp, raw)
			case <-ctx.Done():
				return
			}
		}
	}()
	return func(o runtime.NotificationOptions, audible bool) error {
		select {
		case queue <- toastXML(o, audible):
			return <-result
		case <-ctx.Done():
			return ctx.Err()
		}
	}, nil
}

// Only the opaque in-memory lookup ID is passed to the activation callback.
func toastXML(o runtime.NotificationOptions, audible bool) string {
	audio := `<audio silent="true"/>`
	if audible {
		audio = `<audio src="ms-winsoundevent:Notification.IM"/>`
	}
	return `<toast launch="` + html.EscapeString(o.ID) + `"><visual><binding template="ToastGeneric"><text>` +
		html.EscapeString(o.Title) + `</text><text>` + html.EscapeString(o.Body) + `</text></binding></visual>` + audio + `</toast>`
}
