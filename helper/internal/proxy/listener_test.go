package proxy

import (
	"net"
	"testing"
	"time"
)

func TestConnectionLimitReleasesSlotAndStops(t *testing.T) {
	base, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	listener := newLimitListener(base, 1)
	defer listener.Close()
	addr := listener.Addr().String()
	firstClient, err := net.Dial("tcp4", addr)
	if err != nil {
		t.Fatal(err)
	}
	defer firstClient.Close()
	first, err := listener.Accept()
	if err != nil {
		t.Fatal(err)
	}
	secondClient, err := net.Dial("tcp4", addr)
	if err != nil {
		t.Fatal(err)
	}
	defer secondClient.Close()
	accepted := make(chan net.Conn, 1)
	go func() { conn, _ := listener.Accept(); accepted <- conn }()
	select {
	case <-accepted:
		t.Fatal("accepted above the connection limit")
	case <-time.After(25 * time.Millisecond):
	}
	_ = first.Close()
	select {
	case second := <-accepted:
		if second == nil {
			t.Fatal("waiting socket was not accepted")
		}
		defer second.Close()
	case <-time.After(time.Second):
		t.Fatal("slot did not become available")
	}
	stopped := make(chan error, 1)
	go func() { _, err := listener.Accept(); stopped <- err }()
	_ = listener.Close()
	select {
	case err := <-stopped:
		if err == nil {
			t.Fatal("closed listener accepted another socket")
		}
	case <-time.After(time.Second):
		t.Fatal("listener shutdown blocked")
	}
}
