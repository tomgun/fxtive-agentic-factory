package process

import (
	"bytes"
	"io"
	"testing"
)

func TestBounded(t *testing.T) {
	w := &limited{remaining: 4}
	_, e := io.Copy(w, bytes.NewBufferString("too long"))
	if e == nil {
		t.Fatal()
	}
}

func TestCumulativeBound(t *testing.T) {
	b := limited{remaining: 4}
	if n, err := b.Write([]byte("abcd")); n != 4 || err != nil {
		t.Fatal(n, err)
	}
	if n, err := b.Write([]byte("x")); n != 0 || err == nil || b.Buffer.String() != "abcd" {
		t.Fatal(n, err)
	}
}
