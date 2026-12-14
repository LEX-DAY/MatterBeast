package update

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
)

const MaxBytes = 256 << 20

var Packages = map[string]string{
	"windows/amd64": "MatterBeast-amd64-installer.exe",
	"windows/arm64": "MatterBeast-arm64-installer.exe",
	"linux/amd64":   "matterbeast-linux-amd64.tar.gz",
	"linux/arm64":   "matterbeast-linux-arm64.tar.gz",
	"darwin/amd64":  "MatterBeast.zip",
	"darwin/arm64":  "MatterBeast.zip",
}

type Manifest struct {
	Version string            `json:"version"`
	SHA256  map[string]string `json:"sha256"`
}

type Signed struct {
	Manifest  json.RawMessage `json:"manifest"`
	Signature []byte          `json:"signature"`
}

var versionPattern = regexp.MustCompile(`^(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})\.(0|[1-9][0-9]{0,4})$`)

func IsNewer(version, current string) bool {
	if !versionPattern.MatchString(version) || !versionPattern.MatchString(current) {
		return false
	}
	a, b := strings.Split(version, "."), strings.Split(current, ".")
	for i := range a {
		next, _ := strconv.Atoi(a[i])
		old, _ := strconv.Atoi(b[i])
		if next != old {
			return next > old
		}
	}
	return false
}

func (m Manifest) Validate() error {
	if !versionPattern.MatchString(m.Version) {
		return errors.New("Некорректная версия обновления")
	}
	for _, name := range Packages {
		hash, err := hex.DecodeString(m.SHA256[name])
		if err != nil || len(hash) != sha256.Size {
			return fmt.Errorf("Нет контрольной суммы для %s", name)
		}
	}
	return nil
}

func Verify(data []byte, key ed25519.PublicKey) (Manifest, error) {
	var signed Signed
	var manifest Manifest
	if len(key) != ed25519.PublicKeySize || json.Unmarshal(data, &signed) != nil ||
		!ed25519.Verify(key, signed.Manifest, signed.Signature) || json.Unmarshal(signed.Manifest, &manifest) != nil {
		return Manifest{}, errors.New("Не удалось проверить подпись обновления")
	}
	return manifest, manifest.Validate()
}

func CopyPackage(dst io.Writer, src io.Reader, checksum string) error {
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, hash), io.LimitReader(src, MaxBytes+1))
	if err != nil || n == 0 || n > MaxBytes || hex.EncodeToString(hash.Sum(nil)) != checksum {
		return errors.New("Не удалось загрузить пакет или проверить его контрольную сумму")
	}
	return nil
}
