package main

/*
#cgo CFLAGS: -x objective-c -fblocks
#cgo LDFLAGS: -framework Foundation -framework UserNotifications
#include <stdlib.h>
#import <dispatch/dispatch.h>
#import <Foundation/Foundation.h>
#import <UserNotifications/UserNotifications.h>

static int silentAlert(const char *identifier, const char *title, const char *body) {
 @autoreleasepool {
  if (@available(macOS 10.14, *)) {
   UNMutableNotificationContent *content = [[[UNMutableNotificationContent alloc] init] autorelease];
   content.title = [NSString stringWithUTF8String:title];
   content.body = [NSString stringWithUTF8String:body];
   UNNotificationRequest *request = [UNNotificationRequest requestWithIdentifier:[NSString stringWithUTF8String:identifier] content:content trigger:nil];
   __block int ok = 0;
   dispatch_semaphore_t done = dispatch_semaphore_create(0);
   [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:request withCompletionHandler:^(NSError *error) {
     ok = error == nil;
     dispatch_semaphore_signal(done);
   }];
   long timeout = dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 5*NSEC_PER_SEC));
   dispatch_release(done);
   return timeout ? 0 : ok;
  }
  return 0;
 }
}
*/
import "C"

import (
	"context"
	"errors"
	"unsafe"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func sendNotification(ctx context.Context, o runtime.NotificationOptions, audible bool) error {
	if audible {
		return runtime.SendNotification(ctx, o)
	}
	id, title, body := C.CString(o.ID), C.CString(o.Title), C.CString(o.Body)
	defer C.free(unsafe.Pointer(id))
	defer C.free(unsafe.Pointer(title))
	defer C.free(unsafe.Pointer(body))
	if C.silentAlert(id, title, body) == 0 {
		return errors.New("Не удалось показать уведомление")
	}
	return nil
}
