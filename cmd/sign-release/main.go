// Command sign-release signs the verified packages using the maintainer's system keyring.
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/ri0n/matterleast/internal/update"
	"github.com/zalando/go-keyring"
)

const service = "MatterBeast.Release"
const account = "stable-v1"

func signingKey(init bool) (ed25519.PrivateKey, error) {
	encoded, err := keyring.Get(service, account)
	if errors.Is(err, keyring.ErrNotFound) && init {
		_, key, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			return nil, err
		}
		return key, keyring.Set(service, account, base64.StdEncoding.EncodeToString(key.Seed()))
	}
	if err != nil {
		return nil, err
	}
	seed, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(seed) != ed25519.SeedSize {
		return nil, errors.New("invalid release key")
	}
	return ed25519.NewKeyFromSeed(seed), nil
}

func digest(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	hash := sha256.New()
	n, err := io.Copy(hash, io.LimitReader(file, update.MaxBytes+1))
	if err != nil {
		return "", err
	}
	if n == 0 || n > update.MaxBytes {
		return "", errors.New("invalid package size")
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func run() error {
	init := flag.Bool("init", false, "initialize the signing key and display its public key")
	dir := flag.String("dir", "", "verified distribution directory")
	version := flag.String("version", "", "release version")
	flag.Parse()
	key, err := signingKey(*init)
	if err != nil {
		return err
	}
	pub := key.Public().(ed25519.PublicKey)
	if *init {
		fmt.Println(base64.StdEncoding.EncodeToString(pub))
		return nil
	}
	if *dir == "" {
		return errors.New("missing package directory")
	}
	m := update.Manifest{Version: *version, SHA256: make(map[string]string)}
	for _, name := range update.Packages {
		if m.SHA256[name] != "" {
			continue
		}
		hash, err := digest(filepath.Join(*dir, name))
		if err != nil {
			return err
		}
		m.SHA256[name] = hash
	}
	if err := m.Validate(); err != nil {
		return err
	}
	manifest, err := json.Marshal(m)
	if err != nil {
		return err
	}
	data, err := json.Marshal(update.Signed{Manifest: manifest, Signature: ed25519.Sign(key, manifest)})
	if err != nil {
		return err
	}
	if _, err = update.Verify(data, pub); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(*dir, "stable.json"), data, 0644)
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
