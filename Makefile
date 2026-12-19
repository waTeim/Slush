SHELL := /bin/sh
.DEFAULT_GOAL := help
-include local.mk

# A values file owns the deployed image. Only fall back to explicit build
# settings when no file was selected, before filling in the Docker defaults.
HELM_VALUES   ?=
ifneq ($(strip $(HELM_VALUES)),)
HELM_SOURCE = -f "$(HELM_VALUES)"
else ifneq ($(strip $(IMAGE)$(REGISTRY)$(TAG)),)
HELM_SOURCE = --set-string "image.reference=$(IMAGE)"
endif

TAG           ?= 7.0.0-beta.1
REGISTRY      ?=
IMAGE         ?= $(if $(REGISTRY),$(REGISTRY)/)slush:$(TAG)
# Strip the tag from the last path component only, preserving registry ports.
LATEST_IMAGE = $(shell printf '%s\n' '$(IMAGE)' | sed 's/:[^/:]*$$//'):latest
PLATFORM      ?= linux/amd64
GAME_PORT     ?= 5154
INBOX_PORT    ?= 9090
DATA          ?= data
DOCKER        ?= docker
GO            ?= go
NODE          ?= node
HELM          ?= helm
CHART         ?= ./chart
RELEASE       ?= slush
HELM_TIMEOUT  ?= 180s
KUBECTL       ?= kubectl
CONTEXT       ?=
NAMESPACE     ?=
STORAGE_CLASS ?=
EXISTING_CLAIM ?=
PULL_SECRET   ?=
INGRESS_ENABLED ?=
GAME_HOST     ?=
INGRESS_CLASS ?=
TLS_SECRET    ?=
CLUSTER_ISSUER ?=
NS = $(if $(NAMESPACE),--namespace "$(NAMESPACE)")
KUBE = $(KUBECTL) $(if $(CONTEXT),--context "$(CONTEXT)") $(NS)
HELM_CLUSTER = $(if $(CONTEXT),--kube-context "$(CONTEXT)") $(NS)
# Let the chart resolve resource names, including any name overrides.
CHART_ARGS = $(HELM_SOURCE) \
	$(if $(PULL_SECRET),--set-string "imagePullSecrets[0].name=$(PULL_SECRET)") \
	$(if $(STORAGE_CLASS),--set-string "persistence.storageClass=$(STORAGE_CLASS)") \
	$(if $(EXISTING_CLAIM),--set-string "persistence.existingClaim=$(EXISTING_CLAIM)") \
	$(if $(INGRESS_ENABLED),--set "ingress.enabled=$(INGRESS_ENABLED)") \
	$(if $(GAME_HOST),--set-string "ingress.host=$(GAME_HOST)") \
	$(if $(INGRESS_CLASS),--set-string "ingress.className=$(INGRESS_CLASS)") \
	$(if $(TLS_SECRET),--set-string "ingress.tlsSecret=$(TLS_SECRET)") \
	$(if $(CLUSTER_ISSUER),--set-string "ingress.clusterIssuer=$(CLUSTER_ISSUER)")
DOCKER_TAGS = --tag "$(IMAGE)" $(if $(filter %:latest,$(IMAGE)),,--tag "$(LATEST_IMAGE)")
DOCKER_BUILD = $(DOCKER) buildx build --pull --platform "$(PLATFORM)" --build-arg "VERSION=$(TAG)" $(DOCKER_TAGS)
LDFLAGS = -s -w -X main.version=$(TAG)

.PHONY: help dev test test-egress offline binary linux build image push lint render deploy status inbox play logs package
help:
	@printf '%s\n' 'make dev       Local game and private inbox. Refresh after changing src/' \
	 'make test      Test the server and V7 gameplay' \
	 'make test-egress  Check live outbound isolation with two temporary pods' \
	 'make binary    Native executable in bin/' \
	 'make linux     Static Linux AMD64 executable in bin/' \
	 'make offline   Build the standalone HTML file in dist/' \
	 'make build     Alias for make image' \
	 'make image     Build and load $(IMAGE) and its latest tag for $(PLATFORM)' \
	 'make push      Build and publish $(IMAGE) and its latest tag' \
	 'make lint      Check the Helm chart locally' \
	 'make render    Render the Helm chart offline' \
	 'make deploy    Install or upgrade Helm release $(RELEASE) and wait for readiness' \
	 'make play      Forward the game to localhost:$(GAME_PORT)' \
	 'make inbox     Forward the private inbox to localhost:$(INBOX_PORT)' \
	 'make status    Show Helm release status' \
	 'make logs      Follow server logs' \
	 'make package   Create a source ZIP' \
	 'Ingress is off by default. For HTTPS set INGRESS_ENABLED=true and GAME_HOST.' \
	 'See chart/README.md for deployment settings.'

dev:
	$(GO) run -ldflags "$(LDFLAGS)" ./server -listen=127.0.0.1:$(GAME_PORT) -inbox-port=$(INBOX_PORT) -data="$(DATA)"

test:
	$(GO) test ./...
	$(NODE) --test test/game.test.mjs
	@set -e; for file in src/play/*.js; do $(NODE) --check "$$file"; done
	@set -e; for file in tests/*.cjs; do $(NODE) "$$file"; done

test-egress:
	@python3 scripts/test-egress.py "$(RELEASE)" $(KUBE)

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

lint:
	$(HELM) lint "$(CHART)" --strict $(CHART_ARGS)

render:
	@$(HELM) template "$(RELEASE)" "$(CHART)" --skip-tests $(NS) $(CHART_ARGS)

deploy:
	$(HELM) upgrade --install "$(RELEASE)" "$(CHART)" $(HELM_CLUSTER) --reset-values --wait --timeout "$(HELM_TIMEOUT)" $(CHART_ARGS)

status:
	$(HELM) status "$(RELEASE)" $(HELM_CLUSTER)

# Look up the installed name even when the local values have since changed.
define release_resource
set -eu; \
resource=$$($(KUBE) get $(1) -l "app.kubernetes.io/instance=$(RELEASE),app.kubernetes.io/managed-by=Helm" -o name); \
set -- $$resource; \
if [ "$$#" -ne 1 ]; then echo "Expected one $(1) for Helm release $(RELEASE), found $$#" >&2; exit 1; fi
endef

inbox:
	@echo 'Inbox at http://127.0.0.1:$(INBOX_PORT)/inbox'
	@$(call release_resource,deployment); \
	$(KUBE) port-forward --address 127.0.0.1 "$$resource" $(INBOX_PORT):9090

play:
	@echo 'Game at http://127.0.0.1:$(GAME_PORT)/'
	@$(call release_resource,service); \
	$(KUBE) port-forward --address 127.0.0.1 "$$resource" $(GAME_PORT):http

logs:
	@$(call release_resource,deployment); \
	$(KUBE) logs -f "$$resource"

package:
	python3 scripts/package.py
