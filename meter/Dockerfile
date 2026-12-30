# The upstream module and its dependencies are checked by Go module sums.
FROM golang:1.26.9-bookworm AS sources
ENV GOMAXPROCS=2 CGO_ENABLED=0
WORKDIR /src
RUN --mount=type=cache,target=/go/pkg/mod \
    go mod download github.com/livekit/livekit-server@v1.14.1 && \
    cp -r /go/pkg/mod/github.com/livekit/livekit-server@v1.14.1/. . && \
    chmod -R u+w . && \
    go mod download
FROM sources AS compiled
COPY classroom_meter.go classroom_meter_test.go pkg/telemetry/
COPY attach.sh /tmp/attach.sh
RUN sed -i 's/\r$//' /tmp/attach.sh && sh /tmp/attach.sh
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    go test -mod=readonly -p 2 -vet=off ./pkg/telemetry -run '^TestClassroomMeter$' && \
    go build -mod=readonly -p 2 -trimpath -o /bin/classroom-livekit ./cmd/server

FROM livekit/livekit-server:v1.14.1 AS gateway
COPY --from=compiled /bin/classroom-livekit /usr/local/bin/classroom-livekit
COPY --from=compiled /src/LICENSE /usr/local/share/livekit/LICENSE
ENTRYPOINT ["/usr/local/bin/classroom-livekit"]
