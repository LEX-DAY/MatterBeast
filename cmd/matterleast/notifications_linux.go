package main

import (
	"context"
	"html"
	"time"

	"github.com/godbus/dbus/v5"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const notifyInterface = "org.freedesktop.Notifications"

func initNotifications(ctx context.Context, _ func(string)) (notifyFunc, error) {
	return func(o runtime.NotificationOptions, audible bool) error { return sendNotification(ctx, o, audible) }, nil
}

func sendNotification(ctx context.Context, o runtime.NotificationOptions, audible bool) error {
	bus, err := dbus.SessionBus()
	if err != nil {
		return err
	}
	hints := map[string]dbus.Variant{"suppress-sound": dbus.MakeVariant(!audible)}
	if audible {
		hints["sound-name"] = dbus.MakeVariant("message-new-instant")
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return bus.Object(notifyInterface, "/org/freedesktop/Notifications").CallWithContext(ctx, notifyInterface+".Notify", 0,
		"MatterBeast", uint32(0), "", o.Title, html.EscapeString(o.Body), []string{}, hints, int32(-1)).Err
}
