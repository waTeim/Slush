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

Open [the game](http://127.0.0.1:5154/) and [the inbox](http://127.0.0.1:9090/inbox). Hold W through the first jump. Aiming and throwing are automatic. Press Esc and choose **Give feedback** to test delivery. Local submissions go in `data/`.

Refresh the page after an edit under `src/`. Restart `make dev` after changing Go code or an inbox template. For a second checkout, run `make dev GAME_PORT=5155 INBOX_PORT=9091 DATA=data/second` in that checkout. Each can run a different branch without sharing ports or feedback.

| File | What to change |
| --- | --- |
| `src/index.html` | Start screen, HUD, pause menu and feedback form |
| `src/play/physics.js` | Steering, terrain, camera tracking, rivals, jump physics and scoring. Start with `CRUISE`, `BASE_DELAY` and `TURBO_DELAY` |
| `src/play/game.js` | Controls, audio, HUD updates and game loop |
| `src/play/render.js` and `valley.js` | Perspective, scenery, characters, effects and sky |
| `src/play/game.css` and `beta.css` | Layout and styling |
| `src/play/beta.js` | Submissions and link sharing |
| `server/` | HTTP handlers, durable feedback storage, private inbox and server tests |
| `tests/` | Gameplay test suites |
| `test/game.test.mjs` | Standalone bundle checks and gameplay tests |
| `chart/` | Helm chart for the Deployment, Service, PVC and optional Ingress |

If you want a second Git worktree, run `git worktree add -b experiment ../slush-experiment HEAD` in a committed checkout. The ZIP created by `make package` contains just a source snapshot. If you have a backup with a Git bundle, follow its `RESTORE.md` to recover the history.

## Lamps, gifts and Ultras

All seven skaters automatically aim at nearby rivals, then at scenery when no rival is in range. Steer with the mouse, WASD, arrow keys or the touch stick. The ring on the map follows your next pickup. Use Tab or tap the map for a larger view.

- Fill your lamp rack, then collect a street or sleigh gift. The rack holds one lamp at levels 1–2, two at levels 3–4 and three at level 5.
- With a full rack, the gift trades one lamp for **nine Blizzard shots** before you grow. Each conversion adds to your reserve. Gifts keep their normal rewards, including boosts from the sleigh. Crashes and coal can knock lamps loose. Your stored shots are safe.
- Press **Space** or tap **Ultra** to switch on Blizzard shots. Press again to save the rest. With a target in range, every throw is a Blizzard. Nine shots last three seconds at the normal rate, and Overdrive fires them faster. The switch turns off when you run out and stays off when you refill.
- Each Blizzard tags rivals within 12 metres of impact for 5 points each and shakes snow from up to three nearby objects. Look for crowds near buildings or trees.

## Compare routes and inventory use

Run `node scripts/playtest.mjs` to compare four strategies across 20 seeded Village rounds each. Use `node scripts/playtest.mjs 3` for a quick check. The first two strategies are idle and holding W. The other two steer toward the map ring with W, A and D. One saves every Ultra, the other switches on as soon as a shot is available.

The benchmark runs the game loop at a simulated 60 fps and 1280 × 720 with painting and audio disabled. It reports outright wins and median scores, pickups, Ultras and hits. Gift counts include sleigh drops. All strategies start from the same seeds, but game events can change later random draws and routes. Test with people separately to evaluate handling and timing.

## Build the container locally

From the repository root, run `make image` or `make build`. Docker Buildx builds once and loads both the configured tag and `latest` locally. The defaults are `slush:6.0-beta.1` and `slush:latest` for Linux AMD64. The Docker build needs access to the Go base image. It runs independently of your Kubernetes cluster and local Go installation. For a native Apple Silicon build, use `make build PLATFORM=linux/arm64`. The separate `make push` target builds once and publishes both tags to the same repository.

```sh
make build
docker run --rm -p 127.0.0.1:5154:5154 -v slush-feedback:/data slush:6.0-beta.1
```

Open [the game](http://127.0.0.1:5154/). Check [readiness](http://127.0.0.1:5154/readyz) to confirm that the process can write to the feedback volume. The inbox stays on the container's loopback interface.

## Build and deploy

The Dockerfile uses a native Go build stage to cross-compile for `PLATFORM`, which defaults to `linux/amd64`. The runtime image contains the static binary and browser files. The process runs as UID and GID 10001.

1. Copy `local.mk.example` to `local.mk`. Set `REGISTRY` to the registry and optional repository prefix, without a scheme or trailing slash. Set `TAG` to a unique version on each deployment. The image name defaults to `REGISTRY/slush:TAG`.
2. Set `CONTEXT` and `NAMESPACE` to an existing context and namespace, or leave them unset to use the current defaults. For local Helm settings, copy `values.yaml.example` to `values.yaml` and set `HELM_VALUES = values.yaml` in `local.mk`. With that file selected, set the deployment image in YAML. Docker build settings stay independent. Helm derives resource names from the release and chart unless you supply name overrides.
3. Ingress is disabled by default. For HTTPS, set `ingress.enabled` to `true` and `ingress.host` to your DNS name in the values file. See [the chart guide](chart/README.md) for certificate, storage and registry settings.
4. Review the rendered YAML, then publish and deploy when ready. Docker needs write access to the registry. The cluster must be able to pull the same image.

```sh
make render
make push
make deploy
make status
```

`make render` runs Helm locally. `make push` publishes the versioned image and `latest`. `make deploy` installs or upgrades the Helm release and waits for readiness. Pushing a new image to `latest` alone does not trigger a rollout if the pod template stays unchanged.

For an initial test without public DNS, run `make play` and open [the forwarded game](http://127.0.0.1:5154/). Use `make inbox` in a separate terminal and visit [the private inbox](http://127.0.0.1:9090/inbox). If local development is running, use `make play GAME_PORT=5155` and `make inbox INBOX_PORT=9091` and open those ports instead. Each forward runs until Ctrl+C or pod replacement.

## Feedback and operations

- Review the [public access checklist](chart/README.md#before-opening-internet-access) before enabling ingress. Start with port forwarding. The hosted game has no sign-in.
- The server allows a burst of 80 requests per source and replenishes 20 per second. PNG downloads also use a budget of 18, replenished at one per second. Feedback attempts have a separate burst of eight, replenished at one every 30 seconds. A source is an IPv4 address or IPv6 /64. Without trusted proxy settings, users behind a proxy share a budget. These short-lived counters stay in memory. Slush does not write addresses into feedback files.
- At most 64 ordinary requests and eight submissions run concurrently, excluding Kubernetes probes. Excess requests receive HTTP 429 or 503. The feedback form offers to copy the note if delivery fails. Saving new notes pauses at 10,000 entries and preserves the existing inbox.
- Port 5154 serves the game, `POST /api/feedback`, `/healthz` and `/readyz`. The browser sends a random submission ID, mode, vote, topic and note only when the player submits. The server adds a build tag and timestamp. Retries reuse the same ID. The whole instance accepts up to 60 new responses per minute and 500 per hour.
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
