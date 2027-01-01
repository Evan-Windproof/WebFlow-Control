package proxy

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Mapping struct {
	Domain string `json:"domain"`
	IP     string `json:"ip"`
	Port   int    `json:"port"`
}

type Proxy struct {
	mu       sync.RWMutex
	mappings map[string]Mapping
	server   *http.Server
	listener net.Listener
	token    string
	tunnels  map[net.Conn]struct{}
	dialer   net.Dialer
}

func New() *Proxy {
	return &Proxy{mappings: make(map[string]Mapping), tunnels: make(map[net.Conn]struct{}),
		dialer: net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}}
}

func domain(host string) string {
	return strings.TrimSuffix(strings.ToLower(host), ".")
}

func validDomain(host string) bool {
	if len(host) > 253 || net.ParseIP(host) != nil {
		return false
	}
	for _, label := range strings.Split(host, ".") {
		if len(label) == 0 || len(label) > 63 || strings.HasPrefix(label, "-") || strings.HasSuffix(label, "-") {
			return false
		}
		for _, c := range label {
			if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') {
				return false
			}
		}
	}
	return true
}

func (p *Proxy) Replace(items []Mapping) error {
	if len(items) > 2000 {
		return errors.New("too_many_mappings")
	}
	next := make(map[string]Mapping, len(items))
	for _, item := range items {
		item.Domain = domain(item.Domain)
		ip, err := netip.ParseAddr(item.IP)
		if !validDomain(item.Domain) || err != nil || ip.Zone() != "" || item.Port < 0 || item.Port > 65535 {
			return errors.New("invalid_mapping")
		}
		if _, exists := next[item.Domain]; exists {
			return errors.New("duplicate_domain")
		}
		next[item.Domain] = item
	}
	p.mu.Lock()
	p.mappings = next
	p.mu.Unlock()
	return nil
}

func (p *Proxy) Start() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.server != nil {
		return nil
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		listener.Close()
		return err
	}
	p.token = "Basic " + base64.StdEncoding.EncodeToString([]byte("webflow:"+hex.EncodeToString(key)))
	server := &http.Server{Handler: p, ReadHeaderTimeout: 8 * time.Second,
		ReadTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 32768}
	bounded := newLimitListener(listener, 128)
	p.server, p.listener = server, bounded
	go func() { _ = server.Serve(bounded) }()
	return nil
}

func (p *Proxy) Address() (int, string) {
	p.mu.RLock()
	defer p.mu.RUnlock()
	if p.listener == nil {
		return 0, ""
	}
	return p.listener.Addr().(*net.TCPAddr).Port, p.token
}

func (p *Proxy) Stop() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.server == nil {
		return
	}
	_ = p.server.Close()
	_ = p.listener.Close()
	for conn := range p.tunnels {
		_ = conn.Close()
	}
	p.server, p.listener, p.token = nil, nil, ""
}

func (p *Proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	connect := r.Method == http.MethodConnect
	host := r.URL.Hostname()
	if connect {
		var err error
		var authorityPort string
		host, authorityPort, err = net.SplitHostPort(r.Host)
		port, portErr := strconv.Atoi(authorityPort)
		if err != nil || portErr != nil || port < 1 || port > 65535 {
			http.Error(w, "Invalid CONNECT authority", 400)
			return
		}
	} else if !r.URL.IsAbs() || r.URL.Scheme != "http" || r.URL.User != nil ||
		r.URL.Fragment != "" || !strings.EqualFold(r.Host, r.URL.Host) {
		http.Error(w, "Absolute HTTP proxy request required", 400)
		return
	}
	p.mu.RLock()
	mapping, found := p.mappings[domain(host)]
	token := p.token
	p.mu.RUnlock()
	if token == "" || subtle.ConstantTimeCompare([]byte(token), []byte(r.Header.Get("Proxy-Authorization"))) != 1 {
		w.Header().Set("Proxy-Authenticate", `Basic realm="WebFlow Helper"`)
		http.Error(w, "Proxy authorization required", http.StatusProxyAuthRequired)
		return
	}
	if !found {
		http.Error(w, "No enabled mapping for this domain", 403)
		return
	}
	port := mapping.Port
	if port == 0 {
		port = 80
		if connect {
			port = 443
		}
	}
	target := net.JoinHostPort(mapping.IP, strconv.Itoa(port))
	if connect {
		p.tunnel(w, r, target, token)
		return
	}

	transport := &http.Transport{DisableKeepAlives: true, DisableCompression: true,
		ResponseHeaderTimeout: 12 * time.Second, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return p.dialer.DialContext(ctx, "tcp", target)
		}}
	defer transport.CloseIdleConnections()
	req := r.Clone(r.Context())
	req.RequestURI = ""
	cleanHeaders(req.Header)
	resp, err := transport.RoundTrip(req)
	if err != nil {
		http.Error(w, "Mapped target unavailable", 502)
		return
	}
	defer resp.Body.Close()
	cleanHeaders(resp.Header)
	for name, values := range resp.Header {
		w.Header()[name] = values
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

func cleanHeaders(header http.Header) {
	for _, value := range header.Values("Connection") {
		for _, field := range strings.Split(value, ",") {
			header.Del(strings.TrimSpace(field))
		}
	}
	for _, field := range []string{"Connection", "Proxy-Connection", "Proxy-Authenticate",
		"Proxy-Authorization", "Keep-Alive", "TE", "Trailer", "Transfer-Encoding", "Upgrade"} {
		header.Del(field)
	}
}

func (p *Proxy) tunnel(w http.ResponseWriter, r *http.Request, target, token string) {
	upstream, err := p.dialer.DialContext(r.Context(), "tcp", target)
	if err != nil {
		http.Error(w, "Mapped target unavailable", 502)
		return
	}
	defer upstream.Close()
	client, buffer, err := http.NewResponseController(w).Hijack()
	if err != nil {
		return
	}
	defer client.Close()
	p.mu.Lock()
	if p.server == nil || p.token != token {
		p.mu.Unlock()
		return
	}
	p.tunnels[client], p.tunnels[upstream] = struct{}{}, struct{}{}
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.tunnels, client)
		delete(p.tunnels, upstream)
		p.mu.Unlock()
	}()
	if _, err := buffer.WriteString("HTTP/1.1 200 Connection Established\r\n\r\n"); err != nil {
		return
	}
	if err := buffer.Flush(); err != nil {
		return
	}

	// Idle deadlines refresh on reads. Half-close preserves in-flight responses.
	done := make(chan struct{}, 2)
	copyStream := func(dst, src net.Conn, reader io.Reader) {
		data := make([]byte, 32*1024)
		for {
			_ = src.SetReadDeadline(time.Now().Add(90 * time.Second))
			n, err := reader.Read(data)
			if n > 0 {
				_ = dst.SetWriteDeadline(time.Now().Add(30 * time.Second))
				if _, writeErr := dst.Write(data[:n]); writeErr != nil {
					break
				}
			}
			if err != nil {
				break
			}
		}
		if tcp, ok := dst.(interface{ CloseWrite() error }); ok {
			_ = tcp.CloseWrite()
		}
		done <- struct{}{}
	}
	go copyStream(upstream, client, buffer.Reader)
	go copyStream(client, upstream, upstream)
	<-done
	<-done
}
