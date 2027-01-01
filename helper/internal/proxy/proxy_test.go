package proxy

import (
	"crypto/tls"
	"crypto/x509"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"sync"
	"testing"
	"time"
)

func fixture(t *testing.T, p *Proxy, target *httptest.Server, domain string) (*http.Client, string) {
	t.Helper()
	host, portText, err := net.SplitHostPort(target.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	port, _ := strconv.Atoi(portText)
	if err := p.Replace([]Mapping{{Domain: domain, IP: host, Port: port}}); err != nil {
		t.Fatal(err)
	}
	if err := p.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Stop)
	listen, token := p.Address()
	server, err := url.Parse(fmt.Sprintf("http://127.0.0.1:%d", listen))
	if err != nil {
		t.Fatal(err)
	}
	transport := &http.Transport{Proxy: http.ProxyURL(server), ProxyConnectHeader: http.Header{"Proxy-Authorization": {token}}}
	t.Cleanup(transport.CloseIdleConnections)
	return &http.Client{Transport: transport, Timeout: 4 * time.Second}, token
}

func TestHTTPHostPortAuthorizationAndConcurrentRequests(t *testing.T) {
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != "portal.example.test:9000" || r.Header.Get("Proxy-Authorization") != "" {
			http.Error(w, "Unexpected authority or credential", 400)
			return
		}
		fmt.Fprint(w, "mapped")
	}))
	defer target.Close()
	p := New()
	client, token := fixture(t, p, target, "portal.example.test")
	call := func(host, auth string) (int, string, error) {
		req, _ := http.NewRequest("GET", "http://"+host+":9000/path", nil)
		req.Header.Set("Proxy-Authorization", auth)
		resp, err := client.Do(req)
		if err != nil {
			return 0, "", err
		}
		defer resp.Body.Close()
		body, err := io.ReadAll(resp.Body)
		return resp.StatusCode, string(body), err
	}
	if code, _, err := call("portal.example.test", ""); err != nil || code != 407 {
		t.Fatalf("missing authorization: %d %v", code, err)
	}
	if code, _, err := call("unmapped.example.test", token); err != nil || code != 403 {
		t.Fatalf("unexpected unmapped forwarding: %d %v", code, err)
	}
	if err := p.Replace([]Mapping{{Domain: "portal.example.test", IP: "localhost"}}); err == nil {
		t.Fatal("accepted a nonliteral target")
	}
	var wg sync.WaitGroup
	for range 12 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if code, body, err := call("portal.example.test", token); err != nil || code != 200 || body != "mapped" {
				t.Errorf("mapping: %d %q %v", code, body, err)
			}
		}()
	}
	wg.Wait()
	target.Close()
	if code, _, err := call("portal.example.test", token); err != nil || code != 502 {
		t.Fatalf("unreachable target: %d %v", code, err)
	}
	p.Stop()
	if port, _ := p.Address(); port != 0 {
		t.Fatal("listener still advertised")
	}
}

func TestConnectPreservesTLSAndCertificateVerification(t *testing.T) {
	target := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, r.TLS.ServerName)
	}))
	defer target.Close()
	p := New()
	name := target.Certificate().DNSNames[0]
	client, _ := fixture(t, p, target, name)
	if response, err := client.Get("https://" + name + "/"); err == nil {
		response.Body.Close()
		t.Fatal("accepted an untrusted certificate")
	}
	roots := x509.NewCertPool()
	roots.AddCert(target.Certificate())
	client.Transport.(*http.Transport).TLSClientConfig = &tls.Config{RootCAs: roots}
	response, err := client.Get("https://" + name + "/")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	body, _ := io.ReadAll(response.Body)
	if response.StatusCode != 200 || string(body) != name {
		t.Fatalf("CONNECT lost SNI: %d %q", response.StatusCode, body)
	}
}

func TestIPv6Mapping(t *testing.T) {
	listener, err := net.Listen("tcp6", "[::1]:0")
	if err != nil {
		t.Skip("IPv6 loopback unavailable")
	}
	target := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(204)
	}))
	target.Listener.Close()
	target.Listener = listener
	target.Start()
	defer target.Close()
	client, token := fixture(t, New(), target, "ipv6.example.test")
	req, _ := http.NewRequest("GET", "http://ipv6.example.test/", nil)
	req.Header.Set("Proxy-Authorization", token)
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 204 {
		t.Fatalf("IPv6 mapping: %d", resp.StatusCode)
	}
}
