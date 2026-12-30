package telemetry

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/livekit/protocol/livekit"
)

// These are the same per-track byte deltas that LiveKit uses for transport
// statistics. A direction refers to the publisher/subscriber, not the host.
// Never retain participant ids, payloads, credentials, or lesson material.
type classroomDelta struct {
	Room    string `json:"room"`
	Up      uint64 `json:"up"`
	Down    uint64 `json:"down"`
	Packets uint64 `json:"packets"`
	Lost    uint64 `json:"lost"`
}
type classroomReport struct {
	Version int              `json:"version"`
	ID      string           `json:"id"`
	Node    string           `json:"node"`
	At      int64            `json:"at"`
	CPU     *float64         `json:"cpu,omitempty"`
	RAM     *float64         `json:"ram,omitempty"`
	Load    *float64         `json:"load,omitempty"`
	Cores   int              `json:"cores"`
	Queue   int              `json:"queue"`
	Dropped uint32           `json:"dropped"`
	Rooms   []classroomDelta `json:"rooms"`
}
type classMeter struct {
	mu                  sync.Mutex
	pending             map[string]*classroomDelta
	node, endpoint, dir string
	secret              []byte
	http                *http.Client
	stopOnce            sync.Once
	stopping, stopped   chan struct{}
	drops               atomic.Uint32
	total, idle         uint64
}

var allowedClassroom = regexp.MustCompile("^(lesson-[a-f0-9]{32}-(stage|floor)|oral-[a-f0-9]{32})$")
var meterFile = regexp.MustCompile("^[0-9]{13}-[a-f0-9]{32}[.]json$")
var classroomMeter *classMeter

func init() {
	addr := os.Getenv("CLASSROOM_METER_URL")
	if addr == "" {
		if os.Getenv("CLASSROOM_METER_REQUIRED") == "1" {
			panic("missing classroom meter endpoint")
		}
		return
	}
	u, err := url.Parse(addr)
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
		(u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost" || (u.Hostname() == "collector" && os.Getenv("CLASSROOM_METER_LAB") == "1")))) {
		panic("invalid classroom meter endpoint")
	}
	key := os.Getenv("CLASSROOM_METER_SECRET")
	node := os.Getenv("CLASSROOM_METER_NODE")
	dir := os.Getenv("CLASSROOM_METER_DIR")
	if len(key) < 32 || len(key) > 256 || !regexp.MustCompile("^[A-Za-z0-9_-]{1,48}$").MatchString(node) || !filepath.IsAbs(dir) {
		panic("classroom meter requires a private spool, node name and signing secret")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		panic("cannot create classroom spool")
	}
	check, err := os.CreateTemp(dir, ".probe-")
	if err != nil {
		panic("classroom spool is not writable")
	}
	check.Close()
	os.Remove(check.Name())
	m := &classMeter{node: node, endpoint: addr, dir: dir, secret: []byte(key), pending: make(map[string]*classroomDelta),
		http:     &http.Client{Timeout: 2500 * time.Millisecond, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
		stopping: make(chan struct{}), stopped: make(chan struct{})}
	classroomMeter = m
	go m.work()
}
func (m *classMeter) add(room string, direction livekit.StreamType, stat *livekit.AnalyticsStat) {
	if stat == nil || !allowedClassroom.MatchString(room) {
		return
	}
	if direction != livekit.StreamType_UPSTREAM && direction != livekit.StreamType_DOWNSTREAM {
		return
	}
	var volume, packets, lost uint64
	for _, s := range stat.Streams {
		if s == nil {
			continue
		}
		volume += s.PrimaryBytes + s.RetransmitBytes + s.PaddingBytes
		packets += uint64(s.PrimaryPackets) + uint64(s.RetransmitPackets) + uint64(s.PaddingPackets)
		lost += uint64(s.PacketsLost)
	}
	if volume == 0 && packets == 0 && lost == 0 {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	d := m.pending[room]
	if d == nil {
		if len(m.pending) >= 10000 {
			m.drops.Add(1)
			return
		}
		d = &classroomDelta{Room: room}
		m.pending[room] = d
	}
	if direction == livekit.StreamType_UPSTREAM {
		d.Up += volume
	} else {
		d.Down += volume
	}
	d.Packets += packets
	d.Lost += lost
}

func (m *classMeter) resources(r *classroomReport) {
	r.Cores = runtime.NumCPU()
	if b, err := os.ReadFile("/proc/stat"); err == nil {
		fields := strings.Fields(strings.SplitN(string(b), "\n", 2)[0])
		if len(fields) >= 9 {
			var total, idle uint64
			for i, v := range fields[1:9] {
				n, _ := strconv.ParseUint(v, 10, 64)
				total += n
				if i == 3 || i == 4 {
					idle += n
				}
			}
			if m.total > 0 && total > m.total && idle >= m.idle && idle-m.idle <= total-m.total {
				x := 100 * (1 - float64(idle-m.idle)/float64(total-m.total))
				r.CPU = &x
			}
			m.total, m.idle = total, idle
		}
	}
	if b, err := os.ReadFile("/proc/meminfo"); err == nil {
		var total, free float64
		for _, row := range strings.Split(string(b), "\n") {
			if strings.HasPrefix(row, "MemTotal:") {
				fmt.Sscanf(row, "MemTotal: %f", &total)
			}
			if strings.HasPrefix(row, "MemAvailable:") {
				fmt.Sscanf(row, "MemAvailable: %f", &free)
			}
		}
		if total > 0 && free > 0 && free <= total {
			x := 100 * (1 - free/total)
			r.RAM = &x
		}
	}
	if b, err := os.ReadFile("/proc/loadavg"); err == nil {
		var load float64
		if n, _ := fmt.Sscanf(string(b), "%f", &load); n == 1 && load >= 0 {
			r.Load = &load
		}
	}
}
func (m *classMeter) files() []string {
	var files []string
	entries, err := os.ReadDir(m.dir)
	if err != nil {
		m.drops.Add(1)
		return files
	}
	for _, f := range entries {
		if f.Type().IsRegular() && meterFile.MatchString(f.Name()) {
			files = append(files, filepath.Join(m.dir, f.Name()))
		}
	}
	sort.Strings(files)
	return files
}
func (m *classMeter) spool(now time.Time, heartbeat bool) {
	m.mu.Lock()
	items := m.pending
	m.pending = make(map[string]*classroomDelta)
	m.mu.Unlock()
	if len(items) == 0 && !heartbeat {
		return
	}
	report := classroomReport{Node: m.node, Version: 1, At: now.UnixMilli(), Dropped: m.drops.Load(), Queue: len(m.files()), Rooms: []classroomDelta{}}
	m.resources(&report)
	write := func() {
		if report.Queue >= 10000 {
			m.drops.Add(1)
			return
		}
		var id [16]byte
		if _, err := rand.Read(id[:]); err != nil {
			m.drops.Add(1)
			return
		}
		report.ID = hex.EncodeToString(id[:])
		b, err := json.Marshal(report)
		if err != nil {
			m.drops.Add(1)
			return
		}
		target := filepath.Join(m.dir, fmt.Sprintf("%d-%s.json", report.At, report.ID))
		if err = os.WriteFile(target+".pending", b, 0600); err == nil {
			err = os.Rename(target+".pending", target)
		}
		if err != nil {
			m.drops.Add(1)
			return
		}
		report.Queue++
	}
	for _, r := range items {
		if len(report.Rooms) == 100 {
			write()
			report.Rooms = []classroomDelta{}
		}
		report.Rooms = append(report.Rooms, *r)
	}
	write()
}

// Retry the same immutable report id with a new timestamp. Never block a
// transport worker on disk or network access.
func (m *classMeter) post(data []byte) bool {
	sent := time.Now().UnixMilli()
	body := base64.RawURLEncoding.EncodeToString(data)
	mac := hmac.New(sha256.New, m.secret)
	fmt.Fprintf(mac, "v1.%d.%s", sent, body)
	envelope, _ := json.Marshal(map[string]any{"sentAt": sent, "data": body, "signature": hex.EncodeToString(mac.Sum(nil))})
	resp, err := m.http.Post(m.endpoint, "application/json", bytes.NewReader(envelope))
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return false
	}
	var receipt struct {
		ID string `json:"id"`
	}
	var batch struct {
		ID string `json:"id"`
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 1024)).Decode(&receipt) == nil &&
		json.Unmarshal(data, &batch) == nil && batch.ID != "" && batch.ID == receipt.ID
}
func (m *classMeter) flush() {
	for i, path := range m.files() {
		if i >= 20 {
			return
		}
		contents, err := os.ReadFile(path)
		if err != nil || len(contents) > 50000 {
			m.drops.Add(1)
			continue
		}
		if !m.post(contents) {
			return
		}
		if os.Remove(path) != nil {
			return
		}
	}
}
func (m *classMeter) work() {
	defer close(m.stopped)
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	last := time.Time{}
	for {
		select {
		case now := <-ticker.C:
			beat := now.Sub(last) >= 15*time.Second
			m.spool(time.Now(), beat)
			if beat {
				last = now
			}
			m.flush()
		case <-m.stopping:
			m.spool(time.Now(), false)
			m.flush()
			return
		}
	}
}
func (m *classMeter) stop() {
	m.stopOnce.Do(func() { close(m.stopping) })
	select {
	case <-m.stopped:
	case <-time.After(4 * time.Second):
	}
}
