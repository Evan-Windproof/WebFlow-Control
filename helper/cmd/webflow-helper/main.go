package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"webflow-control/helper/internal/messaging"
	"webflow-control/helper/internal/proxy"
)

const version = "1.0.0"

type command struct {
	ID        int             `json:"id"`
	Action    string          `json:"action"`
	Revision  string          `json:"revision"`
	Mappings  []proxy.Mapping `json:"mappings"`
	Target    string          `json:"target"`
	ProxyType string          `json:"proxyType"`
	Host      string          `json:"host"`
	Port      int             `json:"port"`
}

type result struct {
	ID            int    `json:"id"`
	OK            bool   `json:"ok"`
	Error         string `json:"error,omitempty"`
	Version       string `json:"version"`
	Revision      string `json:"revision,omitempty"`
	Port          int    `json:"port"`
	Authorization string `json:"authorization,omitempty"`
	Status        int    `json:"status,omitempty"`
	Elapsed       int64  `json:"elapsedMs,omitempty"`
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--version" {
		fmt.Println(version)
		return
	}
	p := proxy.New()
	defer p.Stop()
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	go func() { <-ctx.Done(); _ = os.Stdin.Close() }()
	output := bufio.NewWriter(os.Stdout)
	var revision string
	for {
		var cmd command
		if err := messaging.Read(os.Stdin, &cmd); err != nil {
			if !errors.Is(err, io.EOF) && ctx.Err() == nil {
				fmt.Fprintln(os.Stderr, "Invalid native message")
			}
			return
		}
		response := result{ID: cmd.ID, OK: true, Version: version}
		switch cmd.Action {
		case "status":
		case "start":
			if p.Start() != nil {
				response.Error = "listen_failed"
			}
		case "stop":
			p.Stop()
		case "sync":
			if len(cmd.Revision) == 0 || len(cmd.Revision) > 80 {
				response.Error = "invalid_revision"
			} else if err := p.Replace(cmd.Mappings); err != nil {
				response.Error = err.Error()
			} else {
				revision = cmd.Revision
			}
		case "test":
			response.Status, response.Elapsed, response.Error = probe(ctx, p, cmd)
		default:
			response.Error = "unknown_action"
		}
		response.OK = response.Error == ""
		response.Revision = revision
		response.Port, response.Authorization = p.Address()
		if messaging.Write(output, response) != nil || output.Flush() != nil {
			return
		}
	}
}

func probe(parent context.Context, p *proxy.Proxy, cmd command) (int, int64, string) {
	target, err := url.Parse(cmd.Target)
	if err != nil || target.Hostname() == "" || target.User != nil ||
		(target.Scheme != "http" && target.Scheme != "https") {
		return 0, 0, "invalid_test_url"
	}
	var server url.URL
	var authorization string
	switch cmd.ProxyType {
	case "map":
		port, credential := p.Address()
		if port == 0 {
			return 0, 0, "helper_stopped"
		}
		server = url.URL{Scheme: "http", Host: net.JoinHostPort("127.0.0.1", strconv.Itoa(port))}
		authorization = credential
	case "http", "https", "socks5":
		if cmd.Host == "" || cmd.Port < 1 || cmd.Port > 65535 {
			return 0, 0, "invalid_proxy"
		}
		server = url.URL{Scheme: cmd.ProxyType, Host: net.JoinHostPort(cmd.Host, strconv.Itoa(cmd.Port))}
		if cmd.ProxyType == "socks5" {
			server.Scheme = "socks5h"
		}
	default:
		return 0, 0, "invalid_proxy_type"
	}

	ctx, cancel := context.WithTimeout(parent, 8*time.Second)
	defer cancel()
	transport := &http.Transport{Proxy: http.ProxyURL(&server), DisableKeepAlives: true,
		TLSHandshakeTimeout: 5 * time.Second, ResponseHeaderTimeout: 6 * time.Second}
	defer transport.CloseIdleConnections()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		return 0, 0, "invalid_test_url"
	}
	if authorization != "" {
		if target.Scheme == "http" {
			req.Header.Set("Proxy-Authorization", authorization)
		} else {
			transport.ProxyConnectHeader = http.Header{"Proxy-Authorization": {authorization}}
		}
	}
	start := time.Now()
	resp, err := transport.RoundTrip(req)
	elapsed := time.Since(start).Milliseconds()
	if err != nil {
		if ctx.Err() != nil {
			return 0, elapsed, "timeout"
		}
		return 0, elapsed, "proxy_or_tls_failure"
	}
	resp.Body.Close()
	return resp.StatusCode, elapsed, ""
}
