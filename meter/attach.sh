#!/bin/sh
set -eu
# Pin exactly two hook points in LiveKit v1.14.1. Abort on schema drift.
file=pkg/telemetry/stats.go
lifecycle=pkg/telemetry/telemetryservice.go
test "$(grep -c '^func (t \*telemetryService) TrackStats(.*_roomName .*key StatsKey, stat \*livekit.AnalyticsStat) {' "$file")" -eq 1
test "$(grep -c '^func (t \*telemetryService) Stop() {' "$lifecycle")" -eq 1
! grep -q classroomMeter "$file"
sed -i '/^func (t \*telemetryService) TrackStats(.*{/a\	if classroomMeter != nil \&\& key.track { classroomMeter.add(string(_roomName), key.streamType, stat) }' "$file"
sed -i '/^func (t \*telemetryService) Stop() {/a\	if classroomMeter != nil { classroomMeter.stop() }' "$lifecycle"
grep -q 'classroomMeter.add' "$file"
grep -q 'classroomMeter.stop' "$lifecycle"
gofmt -w "$file" "$lifecycle" pkg/telemetry/classroom_meter*.go
