package messaging

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
)

const MaxMessage = 512 * 1024

func Read(r io.Reader, message any) error {
	var length uint32
	if err := binary.Read(r, binary.NativeEndian, &length); err != nil {
		return err
	}
	if length == 0 || length > MaxMessage {
		return errors.New("invalid message size")
	}
	data := make([]byte, length)
	if _, err := io.ReadFull(r, data); err != nil {
		return err
	}
	return json.Unmarshal(data, message)
}

func Write(w io.Writer, message any) error {
	data, err := json.Marshal(message)
	if err != nil {
		return err
	}
	if len(data) > MaxMessage {
		return errors.New("invalid response size")
	}
	if err := binary.Write(w, binary.NativeEndian, uint32(len(data))); err != nil {
		return err
	}
	_, err = w.Write(data)
	return err
}
