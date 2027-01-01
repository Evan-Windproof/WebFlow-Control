package messaging

import (
	"bytes"
	"encoding/binary"
	"testing"
)

func TestFraming(t *testing.T) {
	var buffer bytes.Buffer
	if err := Write(&buffer, map[string]int{"id": 42}); err != nil {
		t.Fatal(err)
	}
	var out map[string]int
	if err := Read(&buffer, &out); err != nil || out["id"] != 42 {
		t.Fatalf("%v %v", out, err)
	}
	for _, size := range []uint32{0, 10, MaxMessage + 1} {
		buffer.Reset()
		binary.Write(&buffer, binary.NativeEndian, size)
		if err := Read(&buffer, &out); err == nil {
			t.Fatalf("accepted malformed length %d", size)
		}
	}
}
