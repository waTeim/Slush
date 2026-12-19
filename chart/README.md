# Slush Helm chart

Run Make from the game repository root. The chart serves the game on a ClusterIP
Service and keeps the feedback inbox on the pod's loopback interface.

## Check the chart locally

```sh
make lint
make render
make render INGRESS_ENABLED=true GAME_HOST=slush.example.com
```

The first render has no Ingress. The second shows the optional HTTPS route.
Setting `GAME_HOST` alone leaves ingress disabled.

## Release settings

For a local values file, run `cp -n values.yaml.example values.yaml` from the
game repository root. Add `HELM_VALUES = values.yaml` to `local.mk`. Git ignores
both local files. Remove any keys you want to inherit from the chart. Run
`make render` to review the merged settings before deploying.

Set these in `local.mk` or pass them on the Make command line. Use the same
settings for rendering and deploying.

| Make setting | Effect |
| --- | --- |
| `RELEASE` | Helm release name. Defaults to `slush`. The chart determines resource names. |
| `CONTEXT`, `NAMESPACE` | Target Kubernetes context and namespace. Omit to use current defaults. |
| `GAME_PORT` | Local port for `make dev` and `make play`. Defaults to 5154. The pod uses `gamePort` in Helm values, also 5154 by default. |
| `REGISTRY`, `TAG`, `IMAGE` | Docker build and push settings. Make also passes an explicitly configured image to Helm when no values file is selected. |
| `HELM_VALUES` | Path to a values file. When set, the file and chart defaults determine the image. The storage, pull secret and ingress settings below remain explicit overrides. |
| `PULL_SECRET` | Existing image pull secret in the release namespace. |
| `STORAGE_CLASS` | Storage class for a new 1 GiB claim. Omit to use the cluster default. |
| `EXISTING_CLAIM` | Mount an existing writable claim instead of creating one. |
| `INGRESS_ENABLED`, `GAME_HOST` | Set to `true` and a DNS name to enable HTTPS. |
| `INGRESS_CLASS`, `CLUSTER_ISSUER`, `TLS_SECRET` | Default to `nginx`, `letsencrypt` and `<fullname>-tls`. |

The optional Ingress routes the exact paths `/`, `/api/feedback`, `/api/village`
and `/api/leaderboard` and the `/play` prefix to the game's HTTP port. Kubernetes probes reach the
pod directly. The inbox stays on loopback. The chart requests a certificate
for the configured hostname using an existing cert-manager ClusterIssuer.

The public village uses a WebSocket upgrade on `/api/village` through
the same Service and TLS host. Preserve the request host and WebSocket
upgrade headers at any additional proxy. No extra port or outbound connection
is needed. Keep one replica so every client reaches the same in-memory
village. A rollout ends the current match. Check the new route by choosing
**Join village** from two browsers and confirming **2/7 online**.

For V7.0 Beta 2, upgrade the image and chart together so the public host
serves `/api/leaderboard`. Nicknames and scores live in `/data/leaderboard.json`
on the existing feedback claim. No new volume, port or database is needed.
Join with a nickname, finish a round and refresh the page to check that
**Leaderboard** shows your personal best.

## Isolate the game

A dedicated `slush` namespace lets you grant access to the game separately
from your other workloads. Limit who can deploy pods, read Secrets or use
port forwarding there. Cluster-wide permissions still apply. A namespace
alone does not block network traffic.

To prepare a separate release, set `NAMESPACE = slush` in `local.mk` and
keep `HELM_VALUES = values.yaml`. Add this block to your local values.
The policy also works in the current namespace if you want to keep the
existing inbox in place.

```yaml
networkPolicy:
  denyEgress: true
  restrictIngress: true
  ingressControllerNamespace: infra
```

Keep `ingress.enabled` false for the first install. Preview with
`make render NAMESPACE=slush`. The policy selects only this release's game
pods. It grants no outbound connections and no incoming pod connections
while ingress is off. Keep using `make play` and `make inbox`.
Kubernetes node traffic and authorized port forwarding are separate from
pod access. Verify that your network plugin enforces policies and check for
overlapping policies, since Kubernetes combines their allowed traffic.

**Preserve feedback.** The same Helm release name in a different namespace
creates a separate installation. Its new claim starts empty. An existing
claim can only be mounted in its own namespace. Keep the original release
and claim until you have verified the new one. If transferring feedback,
stop submissions, back up the original files and restore them into a new
claim in `slush` before starting the new writer. Set
`persistence.existingClaim` to the restored claim name. Recreate any needed
image pull secrets in the new namespace.

When ready, create the namespace once with `kubectl create namespace slush`
in the intended context if it does not already exist. Use `make deploy` with
the namespace setting above. Once the game is ready, check the forwarded
game and run `helm test slush -n slush --logs`. In restricted mode this
checks that an ordinary test pod cannot reach the Service. A timeout or
refusal alone cannot prove the game is healthy.

### Check outbound isolation

Run `make test-egress` from the game repository root with the same
`CONTEXT`, `NAMESPACE` and `RELEASE` used for deployment. This live test
uses Python 3 and kubectl. It creates a temporary BusyBox HTTP server and
client in the release namespace and requests their deletion on exit. It
does not change the running game, the Service or the installed policy.

The client requests the same page by pod IP three times, bypassing DNS.
It must receive the page, time out with the installed policy's Slush
labels, then receive the page again after the labels are removed. A
readiness gate keeps the client out of the game's ready endpoints while
it shares the labels. A failed control makes the result inconclusive.
Passing demonstrates isolation for this pod-to-pod HTTP path. It does
not test every destination, protocol or policy affecting the game.

### Check the ingress controller

Before enabling ingress, verify the controller selection and networking.

```sh
kubectl -n infra get pods -l app.kubernetes.io/name=ingress-nginx,app.kubernetes.io/component=controller -o custom-columns='NAME:.metadata.name,HOSTNETWORK:.spec.hostNetwork'
```

With ingress enabled, the policy permits the game port (TCP 5154 by default) only from pods matching
both the configured namespace and `networkPolicy.ingressControllerPodLabels`.
Check that the list above contains just the intended controllers. If they
use host networking, verify how your network plugin handles that traffic
before relying on pod selectors. Test the HTTPS route separately.

## Before opening internet access

1. **Check the controller.** The class name alone does not identify the
   implementation. Inspect it with `kubectl get ingressclass nginx -o jsonpath='{.spec.controller}'`
   in the intended context. If it is `k8s.io/ingress-nginx`, check which
   distribution runs it. The community project is
   [retired](https://github.com/kubernetes/ingress-nginx). Use a maintained
   controller and verify that HTTP redirects to HTTPS.
2. **Limit traffic before it reaches the pod.** For class `nginx` the chart
   supplies ingress-nginx annotations for HTTPS redirection, an 8 KiB body
   limit, 20 connections and 20 requests/second per source per controller
   replica. Override individual keys under `ingress.annotations`. Other
   controllers may ignore these annotations. Configure equivalent limits on
   the actual edge. A reverse proxy or CDN upstream of the internet connection
   can absorb traffic that would otherwise saturate that link.
3. **Verify the client address.** By default the game ignores forwarding
   headers. Players behind a proxy share its limits. To separate them, first
   confirm the last proxy overwrites `X-Real-IP` with the verified address.
   Then set `trustedProxyCIDRs` to that proxy's addresses or dedicated subnet.
   Never trust a shared pod network or an address range containing ordinary clients.
   Slush ignores `X-Forwarded-For`. Keep the Service internal.
4. **Check isolation and storage.** The chart requests egress isolation for
   this release with `networkPolicy.denyEgress: true`. Verify the network
   plugin enforces it and check for other policies that allow egress. Watch
   disk space and inodes on the feedback claim. At 10,000 entries, submissions
   pause. To resume, stop the single writer, back up the claim and archive
   older feedback files outside the live directory. Leave `leaderboard.json`
   in place and restart the game to rebuild the inbox index.
5. **Roll out a fresh image.** Docker builds refresh the Go builder with
   `--pull`. Choose a new version tag, set the same image in your Helm values
   and check `make render`. Replacing a `latest` tag alone leaves a running
   pod unchanged. After your rollout, verify the game loads, the browser can
   submit a test note, and the public hostname serves no inbox or probes.

The game has no login. Anyone who can reach the public hostname can play.
For an invite-only beta, require authentication at the edge.

## Deploy and connect

`make deploy` runs `helm upgrade --install` and waits up to 180 seconds for
readiness. Each upgrade uses chart defaults plus the current settings and values
file. Persist overrides in `local.mk` or the values file to carry them forward.
`make status` shows the Helm release.

After deployment, run `make play` and open [the game](http://127.0.0.1:5154/).
Run `make inbox` in a second terminal for [the inbox](http://127.0.0.1:9090/inbox).
Both use local-only port forwarding. `make logs` follows the server log.

The server uses a single writer and a Recreate rollout. The feedback claim
is retained on uninstall. For a claim from an earlier deployment, set
`EXISTING_CLAIM=slush-feedback` and make sure the previous writer has stopped.
Helm does not automatically adopt a Deployment or Service created by kubectl.
