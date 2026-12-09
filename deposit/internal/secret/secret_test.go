package secret

import (
	"context"
	"encoding/base64"
	"fmt"
	"hash/crc32"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func fake(t *testing.T, payload []byte, crc uint32, flavor string) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			if r.Header.Get("Metadata-Flavor") != "Google" {
				http.Error(w, "no flavor", http.StatusForbidden)
				return
			}
			w.Header().Set("Metadata-Flavor", flavor)
			fmt.Fprint(w, `{"access_token":"tok"}`)
		case r.URL.Path == "/v1/projects/p/secrets/s/versions/latest:access":
			if r.Header.Get("Authorization") != "Bearer tok" {
				http.Error(w, "no token", http.StatusUnauthorized)
				return
			}
			fmt.Fprintf(w, `{"payload":{"data":%q,"dataCrc32c":"%d"}}`, base64.StdEncoding.EncodeToString(payload), crc)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	oldToken, oldBase := metadataToken, apiBase
	metadataToken, apiBase = srv.URL+"/token", srv.URL+"/v1/"
	t.Cleanup(func() { metadataToken, apiBase = oldToken, oldBase })
}

func TestAccess(t *testing.T) {
	payload := []byte("word word word")
	fake(t, payload, crc32.Checksum(payload, castagnoli), "Google")
	got, err := Access(context.Background(), "projects/p/secrets/s")
	if err != nil || string(got) != string(payload) {
		t.Fatalf("got %q, %v", got, err)
	}
}

func TestAccessChecksTheChecksum(t *testing.T) {
	payload := []byte("word word word")
	fake(t, payload, crc32.Checksum(payload, castagnoli)+1, "Google")
	if _, err := Access(context.Background(), "projects/p/secrets/s"); err == nil || !strings.Contains(err.Error(), "checksum") {
		t.Fatalf("err = %v", err)
	}
}

func TestAccessNeedsTheMetadataServer(t *testing.T) {
	payload := []byte("word word word")
	fake(t, payload, crc32.Checksum(payload, castagnoli), "")
	if _, err := Access(context.Background(), "projects/p/secrets/s"); err == nil || !strings.Contains(err.Error(), "metadata server") {
		t.Fatalf("err = %v", err)
	}
}

func TestAccessRejectsBadNames(t *testing.T) {
	for _, n := range []string{"s", "projects/p/secrets/s/versions/1", "projects/p/secrets/../x"} {
		if _, err := Access(context.Background(), n); err == nil {
			t.Errorf("%q accepted", n)
		}
	}
}
