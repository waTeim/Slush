SHELL := /bin/sh
.DEFAULT_GOAL := help
-include local.mk

TAG           ?= 6.0-beta.1
REGISTRY      ?=
IMAGE         ?= $(if $(REGISTRY),$(REGISTRY)/)slush:$(TAG)
PLATFORM      ?= linux/amd64
GAME_PORT     ?= 8080
INBOX_PORT    ?= 9090
DATA          ?= data
DOCKER        ?= docker
GO            ?= go
NODE          ?= node
KUBECTL       ?= kubectl
CONTEXT       ?=
NAMESPACE     ?=
STORAGE_CLASS ?=
PULL_SECRET   ?=
GAME_HOST     ?=
INGRESS_CLASS ?= nginx
TLS_SECRET    ?= slush-tls
CLUSTER_ISSUER ?=
export KUBECTL NAMESPACE IMAGE PULL_SECRET STORAGE_CLASS GAME_HOST INGRESS_CLASS TLS_SECRET CLUSTER_ISSUER
KUBE = $(KUBECTL) $(if $(CONTEXT),--context "$(CONTEXT)") $(if $(NAMESPACE),--namespace "$(NAMESPACE)")
DOCKER_BUILD = $(DOCKER) buildx build --platform "$(PLATFORM)" --build-arg "VERSION=$(TAG)" --tag "$(IMAGE)"
LDFLAGS = -s -w -X main.version=$(TAG)

.PHONY: help dev test offline binary linux build image push render deploy status inbox play logs package
help:
	@printf '%s\n' 'make dev       Local game and private inbox. Refresh after changing src/' \
	 'make test      Test the server and V6 gameplay' \
	 'make binary    Native executable in bin/' \
	 'make linux     Static Linux AMD64 executable in bin/' \
	 'make offline   Build the standalone HTML file in dist/' \
	 'make build     Alias for make image' \
	 'make image     Build and load $(IMAGE) for $(PLATFORM)' \
	 'make push      Build and publish $(IMAGE)' \
	 'make render    Print the manifests offline' \
	 'make deploy    Apply the manifests and watch rollout' \
	 'make play      Forward the game to localhost:$(GAME_PORT)' \
	 'make inbox     Forward the private inbox to localhost:$(INBOX_PORT)' \
	 'make status    Check the deployment, volume and service' \
	 'make logs      Follow server logs' \
	 'make package   Create a source ZIP' \
	 'See local.mk.example for configuration.'

dev:
	$(GO) run -ldflags "$(LDFLAGS)" ./server -listen=127.0.0.1:$(GAME_PORT) -inbox-port=$(INBOX_PORT) -data="$(DATA)"

test:
	$(GO) test ./...
	$(NODE) --test test/game.test.mjs
	@set -e; for file in src/play/*.js; do $(NODE) --check "$$file"; done
	@set -e; for file in tests/*.cjs; do $(NODE) "$$file"; done

offline:
	$(NODE) scripts/build.mjs

binary:
	@mkdir -p bin
	CGO_ENABLED=0 $(GO) build -trimpath -ldflags "$(LDFLAGS)" -o bin/slush ./server

linux:
	@mkdir -p bin
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 $(GO) build -trimpath -buildvcs=false -ldflags "$(LDFLAGS)" -o bin/slush-linux-amd64 ./server

build: image
image:
	$(DOCKER_BUILD) --load .

push:
	$(DOCKER_BUILD) --push .

render:
	@sh scripts/render.sh

deploy:
	@set -eu; file=$$(mktemp); trap 'rm -f "$$file"' EXIT; \
	sh scripts/render.sh > "$$file"; \
	$(KUBE) apply -f "$$file"; \
	$(KUBE) rollout status deployment/slush --timeout=180s

status:
	$(KUBE) get deployment/slush service/slush pvc/slush-feedback
	$(KUBE) get pods,ingress -l app.kubernetes.io/name=slush

inbox:
	@echo 'Inbox at http://127.0.0.1:$(INBOX_PORT)/inbox'
	$(KUBE) port-forward --address 127.0.0.1 deployment/slush $(INBOX_PORT):9090

play:
	@echo 'Game at http://127.0.0.1:$(GAME_PORT)/'
	$(KUBE) port-forward --address 127.0.0.1 service/slush $(GAME_PORT):80

logs:
	$(KUBE) logs -f deployment/slush

package:
	python3 scripts/package.py
