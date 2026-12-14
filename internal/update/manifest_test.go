package update

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"testing"
)

func TestVersionOrder(t *testing.T) {
	for _, test := range []struct {
		next  string
		newer bool
	}{{"0.10.0", true}, {"1.0.0", true}, {"0.3.0", false}, {"0.2.9", false}, {"0.4.0-rc", false}, {"../1.0.0", false}} {
		if IsNewer(test.next, "0.3.0") != test.newer {
			t.Errorf("unexpected result for %q", test.next)
		}
	}
}

func TestSignedPackages(t *testing.T) {
	key := ed25519.NewKeyFromSeed(make([]byte, ed25519.SeedSize))
	pub := key.Public().(ed25519.PublicKey)
	file := []byte("example")
	digest := sha256.Sum256(file)
	checksum := hex.EncodeToString(digest[:])
	manifest := Manifest{"0.3.0", map[string]string{}}
	if manifest.Validate() == nil {
		t.Fatal("incomplete matrix accepted")
	}
	for _, name := range Packages {
		manifest.SHA256[name] = checksum
	}
	data, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	signed, err := json.Marshal(Signed{data, ed25519.Sign(key, data)})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Verify(signed, pub); err != nil {
		t.Fatal(err)
	}
	if _, err := Verify(bytes.Replace(signed, []byte("0.3.0"), []byte("9.0.0"), 1), pub); err == nil {
		t.Fatal("forged update accepted")
	}
	if err := CopyPackage(io.Discard, bytes.NewReader(file), checksum); err != nil {
		t.Fatal(err)
	}
	if err := CopyPackage(io.Discard, bytes.NewReader(file[:2]), checksum); err == nil {
		t.Fatal("truncated file accepted")
	}
}
