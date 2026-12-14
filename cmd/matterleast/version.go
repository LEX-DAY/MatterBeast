package main

import (
	_ "embed"
	"encoding/json"
)

//go:embed wails.json
var buildConfig []byte

func (d *Desktop) Version() string {
	var config struct {
		Info struct {
			ProductVersion string `json:"productVersion"`
		} `json:"info"`
	}
	if json.Unmarshal(buildConfig, &config) != nil || config.Info.ProductVersion == "" {
		return "dev"
	}
	return config.Info.ProductVersion
}
