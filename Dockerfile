FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS build
WORKDIR /build
COPY go.mod go.sum ./
RUN go mod download
COPY server/ ./server/
ARG TARGETOS
ARG TARGETARCH
ARG VERSION=7.0.0-beta.1
RUN mkdir -p /out/data && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -buildvcs=false -ldflags="-s -w -X main.version=$VERSION" -o /out/slush ./server

FROM node:22-alpine
WORKDIR /app
COPY --from=build /out/slush /app/slush
COPY --from=build --chown=10001:10001 /out/data /data
COPY src/ /app/src/
USER 10001:10001
EXPOSE 5154
ENTRYPOINT ["/app/slush"]
CMD ["-listen=:5154", "-assets=/app/src", "-data=/data"]
