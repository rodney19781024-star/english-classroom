package telemetry

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/livekit/protocol/livekit"
)

func TestClassroomMeter(t *testing.T) {
	secret := []byte(strings.Repeat("x", 40))
	var report classroomReport
	var fail = true
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var e struct {
			SentAt    int64
			Data      string
			Signature string
		}
		if err := json.NewDecoder(r.Body).Decode(&e); err != nil {
			t.Error(err)
			return
		}
		mac := hmac.New(sha256.New, secret)
		fmt.Fprintf(mac, "v1.%d.%s", e.SentAt, e.Data)
		if hex.EncodeToString(mac.Sum(nil)) != e.Signature {
			t.Error("signature mismatch")
		}
		raw, _ := base64.RawURLEncoding.DecodeString(e.Data)
		if err := json.Unmarshal(raw, &report); err != nil {
			t.Error(err)
		}
		if fail {
			w.WriteHeader(503)
			return
		}
		fmt.Fprintf(w, "{\"id\":\"%s\"}", report.ID)
	}))
	defer server.Close()
	m := &classMeter{dir: t.TempDir(), node: "lab", endpoint: server.URL, secret: secret, http: server.Client(), pending: make(map[string]*classroomDelta)}
	room := "lesson-" + strings.Repeat("a", 32) + "-stage"
	stat := &livekit.AnalyticsStat{Streams: []*livekit.AnalyticsStream{{PrimaryBytes: 120, RetransmitBytes: 33, PaddingBytes: 7, PrimaryPackets: 5, PacketsLost: 1}}}
	m.add("probe-ignored", livekit.StreamType_DOWNSTREAM, stat)
	m.add(room, livekit.StreamType_DOWNSTREAM, stat)
	m.add(room, livekit.StreamType_UPSTREAM, stat)
	m.add(room, livekit.StreamType_DOWNSTREAM, stat)
	m.spool(time.Now(), true)
	m.flush()
	if len(m.files()) != 1 || len(report.Rooms) != 1 {
		t.Fatal("missing spool")
	}
	delta := report.Rooms[0]
	if delta.Up != 160 || delta.Down != 320 || delta.Packets != 15 || delta.Lost != 3 {
		t.Fatal("invalid media deltas")
	}
	id := report.ID
	fail = false
	m.flush()
	if len(m.files()) != 0 || id == "" || id != report.ID {
		t.Fatal("receipt or retry failed")
	}
	if _, err := os.Stat(m.dir); err != nil {
		t.Fatal(err)
	}
}
