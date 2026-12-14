//go:build darwin

package main

import (
	"context"
	"errors"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func initNotifications(ctx context.Context, open func(string)) (notifyFunc, error) {
	if err := runtime.InitializeNotifications(ctx); err != nil {
		return nil, err
	}
	ok, err := runtime.RequestNotificationAuthorization(ctx)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, errors.New("Уведомления запрещены системой")
	}
	runtime.OnNotificationResponse(ctx, func(result runtime.NotificationResult) {
		if result.Error == nil && result.Response.ID != "" {
			open(result.Response.ID)
		}
	})
	return func(o runtime.NotificationOptions, audible bool) error { return sendNotification(ctx, o, audible) }, nil
}
