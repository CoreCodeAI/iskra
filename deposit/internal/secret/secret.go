// Package secret reads Secret Manager versions with the machine's own
// service account, over REST, so a secret never touches the disk.
package secret

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"time"
)

var (
	metadataToken = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
	apiBase       = "https://secretmanager.googleapis.com/v1/"
	nameRE        = regexp.MustCompile(`^projects/[a-z0-9-]+/secrets/[A-Za-z0-9_-]+$`)
	// No proxy and no redirects: the token and the payload go only to the
	// metadata server and to Secret Manager.
	client = &http.Client{
		Timeout:       20 * time.Second,
		Transport:     &http.Transport{Proxy: nil},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	castagnoli = crc32.MakeTable(crc32.Castagnoli)
)

// Access returns the latest version of secret, named
// projects/<project>/secrets/<secret>. The payload's CRC32C is checked.
func Access(ctx context.Context, name string) ([]byte, error) {
	if !nameRE.MatchString(name) {
		return nil, fmt.Errorf("secret name %q is not projects/<project>/secrets/<secret>", name)
	}
	token, err := machineToken(ctx)
	if err != nil {
		return nil, err
	}
	var out struct {
		Payload struct {
			Data   string `json:"data"`
			CRC32C string `json:"dataCrc32c"`
		} `json:"payload"`
	}
	if err := get(ctx, apiBase+name+"/versions/latest:access", map[string]string{"Authorization": "Bearer " + token}, &out, ""); err != nil {
		return nil, fmt.Errorf("access %s: %w", name, err)
	}
	data, err := base64.StdEncoding.DecodeString(out.Payload.Data)
	if err != nil {
		return nil, fmt.Errorf("access %s: payload is not base64", name)
	}
	want, err := strconv.ParseUint(out.Payload.CRC32C, 10, 32)
	if err != nil || crc32.Checksum(data, castagnoli) != uint32(want) {
		clear(data)
		return nil, fmt.Errorf("access %s: payload checksum does not match", name)
	}
	return data, nil
}

func machineToken(ctx context.Context) (string, error) {
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := get(ctx, metadataToken, map[string]string{"Metadata-Flavor": "Google"}, &tok, "Google"); err != nil {
		return "", fmt.Errorf("metadata token: %w", err)
	}
	if tok.AccessToken == "" {
		return "", errors.New("metadata token: empty")
	}
	return tok.AccessToken, nil
}

// get decodes a JSON reply. A non-empty flavor must come back in the
// Metadata-Flavor header, as only the real metadata server sends it.
func get(ctx context.Context, url string, headers map[string]string, v any, flavor string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	for k, h := range headers {
		req.Header.Set(k, h)
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode != http.StatusOK {
		// Error bodies from these endpoints never carry a payload.
		return fmt.Errorf("HTTP %d: %.200s", resp.StatusCode, body)
	}
	if flavor != "" && resp.Header.Get("Metadata-Flavor") != flavor {
		return errors.New("reply is not from the metadata server")
	}
	return json.Unmarshal(body, v)
}
