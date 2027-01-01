package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"webflow-control/helper/internal/proxy"
)

func TestProbeUsesSelectedProxyAndDoesNotFollowRedirect(t *testing.T) {
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Host != "probe.example.test" {
			t.Errorf("proxy got unexpected target %s", r.URL.Host)
		}
		w.Header().Set("Location", "http://different.example.test/")
		w.WriteHeader(http.StatusFound)
	}))
	defer target.Close()
	host, text, err := net.SplitHostPort(target.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	port, _ := strconv.Atoi(text)
	cmd := command{Target: "http://probe.example.test/path", ProxyType: "http", Host: host, Port: port}
	if code, _, category := probe(context.Background(), proxy.New(), cmd); code != 302 || category != "" {
		t.Fatalf("expected a single proxied request, got %d %s", code, category)
	}
	cmd.Target = fmt.Sprintf("file://%s/invalid", host)
	if _, _, category := probe(context.Background(), proxy.New(), cmd); category != "invalid_test_url" {
		t.Fatalf("accepted a non-HTTP test URL: %s", category)
	}
}

func TestProbeReportsDeadline(t *testing.T) {
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-r.Context().Done()
	}))
	defer target.Close()
	host, text, _ := net.SplitHostPort(target.Listener.Addr().String())
	port, _ := strconv.Atoi(text)
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	_, _, category := probe(ctx, proxy.New(), command{
		Target: "http://probe.example.test/", ProxyType: "http", Host: host, Port: port,
	})
	if category != "timeout" {
		t.Fatalf("expected timeout, got %s", category)
	}
}
