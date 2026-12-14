package main

import (
	"encoding/xml"
	"strings"
	"testing"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func TestToastXML(t *testing.T) {
	opts := runtime.NotificationOptions{ID: "opaque", Title: "A & B", Body: `<audio silent="false"/>`}
	for _, audible := range []bool{false, true} {
		raw := toastXML(opts, audible)
		var toast struct {
			Text  []string `xml:"visual>binding>text"`
			Audio []struct {
				Silent bool `xml:"silent,attr"`
			} `xml:"audio"`
		}
		if xml.Unmarshal([]byte(raw), &toast) != nil || len(toast.Text) != 2 || toast.Text[1] != opts.Body || len(toast.Audio) != 1 || toast.Audio[0].Silent == audible || strings.Contains(raw, opts.Body) {
			t.Fatalf("unexpected toast: %q", raw)
		}
	}
}
