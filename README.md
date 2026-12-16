# SLUSH.EXE · Alpine Drift · V6 beta

Play a 150-second round against six computer rivals or choose Free roam. The browser runs the simulation and synthesizes the audio. A single Go process serves the game, accepts feedback and shows the inbox on a separate loopback listener. All game assets are included. The self-hosted instance has its own feedback history and runs independently of the original beta.

## Offline game

Open the root `index.html` directly, or run `make offline` with Node.js 20 or newer to generate `dist/Slush-EXE.html`. The offline and hosted pages share the game scripts, styles and artwork in `src/play/`. Only the hosted page in `src/index.html` loads the feedback controls. Edit the sources and regenerate the standalone file when needed.

## Start editing

Run these commands from this folder. Local development needs Go 1.22 or newer and GNU Make. Tests also use Node.js 20 or newer. There are no npm or Go packages to install.

```sh
make test
make dev
```

Open [the game](http://127.0.0.1:8080/) and [the inbox](http://127.0.0.1:9090/inbox). Hold W and Space through the first jump. Press Esc and choose **Give feedback** to test delivery. Local submissions go in `data/`.

Refresh the page after an edit under `src/`. Restart `make dev` after changing Go code or an inbox template. For a second checkout, run `make dev GAME_PORT=8081 INBOX_PORT=9091 DATA=data/second` in that checkout. Each can run a different branch without sharing ports or feedback.

| File | What to change |
| --- | --- |
| `src/index.html` | Start screen, HUD, pause menu and feedback form |
| `src/play/physics.js` | Steering, terrain, camera tracking, rivals, jump physics and scoring. Start with `CRUISE`, `BASE_DELAY` and `TURBO_DELAY` |
| `src/play/game.js` | Controls, audio, HUD updates and game loop |
| `src/play/render.js` and `valley.js` | Perspective, scenery, characters, effects and sky |
| `src/play/game.css` and `beta.css` | Layout and styling |
| `src/play/beta.js` | Submissions and link sharing |
| `server/` | HTTP handlers, durable feedback storage, private inbox and server tests |
| `tests/` | Five gameplay test suites |
| `test/game.test.mjs` | Standalone bundle checks and gameplay tests |
| `k8s/` | Deployment, Service, PVC and optional Ingress |

If you want a second Git worktree, run `git worktree add -b experiment ../slush-experiment HEAD` in a committed checkout. The ZIP created by `make package` contains just a source snapshot. If you have a backup with a Git bundle, follow its `RESTORE.md` to recover the history.

## Build the container locally

From the repository root, run `make build` (alias for `make image`). It uses Docker Buildx and loads `slush:6.0-beta.1` for Linux AMD64 into the local Docker daemon. The Docker build needs access to the Go base image. It runs independently of your Kubernetes cluster and local Go installation. For a native Apple Silicon build, use `make build PLATFORM=linux/arm64`.

```sh
make build
docker run --rm -p 127.0.0.1:8080:8080 -v slush-feedback:/data slush:6.0-beta.1
```

Open [the game](http://127.0.0.1:8080/). Check [readiness](http://127.0.0.1:8080/readyz) to confirm that the process can write to the feedback volume. The inbox stays on the container's loopback interface.

## Build and deploy

The Dockerfile uses a native Go build stage to cross-compile for `PLATFORM`, which defaults to `linux/amd64`. The runtime image contains the static binary and browser files. The process runs as UID and GID 10001.

1. Copy `local.mk.example` to `local.mk`. Set `REGISTRY` to the registry and optional repository prefix, without a scheme or trailing slash. Set `TAG` to a unique version on each deployment. The image name defaults to `REGISTRY/slush:TAG`.
2. Set `CONTEXT` and `NAMESPACE` to an existing context and namespace. If omitted, kubectl uses its current defaults. Choose a namespace where the resource names `slush` and `slush-feedback` are available. Set `STORAGE_CLASS` if the cluster has no default provisioner. Set `PULL_SECRET` to an existing image pull secret if needed.
3. For a public link, set `GAME_HOST` to a DNS name pointed at your ingress controller. Use the root of that host. Keep the original Host header for the feedback endpoint. The example uses the `nginx` ingress class. Configure an existing `TLS_SECRET` or set `CLUSTER_ISSUER` for cert-manager. Without a host the game stays behind a ClusterIP. Removing the setting later does not delete an existing Ingress.
4. Review the rendered YAML, then publish and deploy when ready. Docker needs write access to the registry. The cluster must be able to pull the same image.

```sh
make render
make push
make deploy
make status
```

`make render` runs kubectl's built-in Kustomize locally. `make push` builds and pushes in one operation. `make deploy` applies the manifests and waits for rollout. It uses the tag in your current configuration. To roll back, use an earlier published tag and run `make deploy` again. Reusing a tag may leave the existing pod or its cached image in place.

For an initial test without public DNS, run `make play` and open [the forwarded game](http://127.0.0.1:8080/). Use `make inbox` in a separate terminal and visit [the private inbox](http://127.0.0.1:9090/inbox). If local development is running, use `make play GAME_PORT=8081` and `make inbox INBOX_PORT=9091` and open those ports instead. Each forward runs until Ctrl+C or pod replacement.

## Feedback and operations

- Port 8080 serves the game, `POST /api/feedback`, `/healthz` and `/readyz`. The browser sends a random submission ID, mode, vote, topic and note only when the player submits. The server adds a build tag and timestamp. Retries reuse the same ID. The whole instance accepts up to 60 new responses per minute and 500 per hour.
- The inbox listens on `127.0.0.1:9090` inside the pod. It relies on local access and Kubernetes permissions to port-forward. Anyone who can forward into the pod or read the volume can read responses. Keep the inbox out of the Service and Ingress.
- One replica writes one JSON file per response to `/data` on the 1 GiB `slush-feedback` claim. Back up this claim before deleting it. The deployment uses `Recreate` to avoid simultaneous writers, so updates briefly interrupt service. To scale out, first move the inbox to a shared transactional store.
- The volume must permit writes by UID or group 10001. If an NFS volume rejects writes, check the provisioned directory's ownership and permissions. Check `make logs` and `make status` for startup problems. Readiness tests storage access.
- `make image` loads a single-platform image into Docker locally. `make binary` builds for the current machine and `make linux` produces a static AMD64 executable. `make package` uses Python 3 to bundle editable source into `dist/`. Local settings, submissions, Git state and compiled binaries stay outside the ZIP.

## Recovery

The tag `v6` holds the recovered single-file game. The tag `v6-source` holds
the editable version that reproduces it. To recover the game without changing
the working tree, run this command from the repository root.

```sh
git show v6:Slush-EXE.html > Slush-v6-recovered.html
```

To verify the V6 source, use a fresh checkout of `v6-source` and run the
following commands. A successful comparison prints nothing.

```sh
node scripts/build.mjs
git show v6:Slush-EXE.html | cmp - dist/Slush-EXE.html
```

The recovered HTML contains 11,365,024 bytes. Its SHA-256 is
`a71eba801cfda1fa4bfaa0321378833a6d12727f6230c44daed1ea544f0b7f44`.

## Preserve changes

Commit the source, assets and tests together. Tag playable releases. For an
independent backup of committed history, create a new bundle, verify it and
keep a copy on separate storage. A bundle captures commits and tags as of the
time it was created. It excludes uncommitted edits.

```sh
git bundle create "../Slush-$(git rev-parse --short HEAD).bundle" --all
git bundle verify "../Slush-$(git rev-parse --short HEAD).bundle"
```
