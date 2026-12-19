# SLUSH.EXE · Alpine Drift · V7.0.0

Choose **Join village** for the shared game, **Solo 2:30** to play against six bots, or **Free roam** to explore. Solo and Free roam run entirely in the browser.

## V7.0.0 release · December 19, 2026

Play together in one public village and compete for the weekly high score. Tilt responds faster to small turns. Giant volleys spread around the target as more heads join, and even a crew of bots can summon King of Christmas.

## Weekly leaderboard

Pick a public nickname before you **Join village**, or leave it blank to play as a guest. Use up to 12 letters (A–Z), digits, spaces, underscores or hyphens. Start with a letter or digit. Names are unique regardless of capitalization.

- **Leaderboard** shows the top 10 players by best round this week, plus your rank and private all-time best. Ties share a rank. The week starts Monday at 00:00 UTC.
- Finish a public round with a nickname to record a score. Only points earned since you took the seat count. If you leave and reconnect, the count starts over. Bots, guests and local games stay off the board.
- A one-year cookie remembers your player in this browser. Edit your nickname and join again to rename yourself without losing your scores. Clearing cookies or switching browsers loses access to the old record, and the old name stays reserved. Only one tab can play under that name at a time.

## Public village

Open the same hosted game on two devices and choose **Join village** on each. No account, room code or host player is needed.

- Up to seven people play together. Each arrival takes over a bot's position, live score and inventory. Guests keep the bot's name. Ultra starts switched off. The village is full when all seven seats have players.
- The name under the clock is yours. Other live players have names above them and turquoise rings on the map. Open the village menu to see live standings with **You**, **Live** and **Bot** labels.
- Every human in a giant can steer, charge a Wrecking Ball, spend their own Ultra reserve and help trigger King of Christmas. The giant shares one dash cooldown. The first successful dash spends the activating driver's shield if Ultra is on.
- Rounds last 2:30. The standings stay up for eight seconds before an automatic rematch. The map and menu leave the clock running. **Leave village** hands your snowman back to a bot. After a disconnect, **Try again** takes the next available seat.
- One server runs one village in memory. The first connection starts the simulation. The last departure or a server restart clears it. Use one replica. Anyone who can reach the site can join and a visitor with multiple tabs can fill multiple seats.

The Go server accepts same-host WebSocket connections on `/api/village`. Browsers send steering and button presses, including a periodic refresh. A Node.js worker runs the shared `physics.js` at 90 steps per second and sends a world update every four steps. It uses local pipes with no additional listener or database. The game server sends each browser its seat and the same shared world. The camera, zoom, sound and tilt calibration stay local.

## Steering and automatic fire

On phones, **Auto** chooses Swipe for an upright or downward-facing screen and Tilt for a flatter grip. You can also pick Swipe, Tilt or Stick before play or in Pause.

All seven skaters aim and fire automatically. Fill your lamp rack and collect a gift to trade one lamp for Blizzard shots or dash shields. **Space** or a tap on **Ultra** controls both reserves.

## Offline game

Open the root `index.html` directly, or run `make offline` with Node.js 20 or newer to generate `dist/Slush-EXE.html`. The offline and hosted pages share the game scripts, styles and artwork in `src/play/`. Only the hosted page in `src/index.html` loads multiplayer and feedback controls. Edit the sources and regenerate the standalone file when needed.

## Start editing

Run these commands from this folder. Local development and tests need GNU Make, Go 1.26 or newer and Node.js 20 or newer on the path. Go downloads the pinned WebSocket dependency. No npm install is needed.

```sh
make test
make dev
```

Open [the game](http://127.0.0.1:5154/) and [the inbox](http://127.0.0.1:9090/inbox). To check multiplayer, join from two tabs and confirm both see **2/7 online**. Leave from one tab and check that its character becomes a bot in the other tab. To try solo play, hold W through the first jump. Aiming and throwing are automatic. Press Esc and choose **Give feedback** to test delivery. Local submissions go in `data/`.

Refresh the page after an edit under `src/`. Leave the village in all tabs before checking physics edits. Restart `make dev` after changing Go code, the embedded worker or an inbox template. For a second checkout, run `make dev GAME_PORT=5155 INBOX_PORT=9091 DATA=data/second` in that checkout. Each can run a different branch without sharing ports or feedback.

| File | What to change |
| --- | --- |
| `src/index.html` | Start screen, HUD, pause menu and feedback form |
| `src/play/physics.js` | Steering, terrain, camera tracking, rivals, jump physics and scoring. Start with `CRUISE`, `BASE_DELAY` and `TURBO_DELAY` |
| `server/village.go` | WebSocket admission, seats, input validation and worker lifetime |
| `server/village.cjs` | Shared simulation, world updates and rematches |
| `server/leaderboard.go` | Browser identity, nickname changes, saved scores and weekly rankings |
| `src/play/village.js` | Join, leave, live roster, network controls and rendering between updates |
| `src/play/game.js` | Controls, audio, HUD updates and game loop |
| `src/play/tilt.js` | Motion permission, grip detection, calibration and tilt filtering |
| `src/play/swipe.js` | Swipe gestures, cruising, braking and reverse |
| `src/play/render.js` and `valley.js` | Perspective, scenery, characters, effects and sky |
| `src/play/game.css` and `hosted.css` | Layout and styling |
| `src/play/voice.js` | Call timing, playback and alternate voices |
| `src/play/announcer.js` | Bundled Japanese speech generated by `scripts/announcer.py` |
| `src/play/feedback.js` | Submissions and link sharing |
| `server/` | HTTP handlers, durable feedback storage, private inbox and server tests |
| `tests/` | Gameplay test suites |
| `test/game.test.mjs` | Standalone bundle checks and gameplay tests |
| `chart/` | Helm chart for the Deployment, Service, PVC and optional Ingress |

If you want a second Git worktree, run `git worktree add -b experiment ../slush-experiment HEAD` in a committed checkout. The ZIP created by `make package` contains just a source snapshot. If you have a backup with a Git bundle, follow its `RESTORE.md` to recover the history.

## Seven heads, one snowman

Bump into a skater to fuse. Giants can absorb more skaters or collide with another giant, all the way up to **seven heads**. Each head after the second adds about 1.46 m to the body's diameter, even at maximum snow. A fully grown seven-headed giant is just over twice as wide as a fully grown pair. Bigger crews turn more slowly. A shielded dash lets you pass through without merging.

- **Steer together.** The first arrow is yours. The giant averages the active steering inputs. Equal opposite turns cancel. Let go to let the others drive. Any human head can brake, reverse or dash.
- **Wrecking Ball** charges when you hold your own arrow steady for one second, even if all six other heads steer against you. Releasing or changing direction restarts an unfinished charge. A full charge waits for the next target. It saves your Blizzard ammo and can trigger a snow shower in one hit.
- **Giant Leap** replaces Dash. Press Shift, right-click or tap the lightning button. The leap recharges in 2.75 seconds. Ultra still spends one shield for the initial dash.
- The landing and Wrecking Ball each produce a 12 m shockwave. Each rival body launched earns **+3 per head**. The ball credits its original crew even if the giant changes shape in flight. Cyan Leap and orange Wrecking Ball banners show these points separately. The results screen totals both moves.
- **Smash any building** at any level. Giants also pull in lamps and gifts from an extra 4.5 m away. All heads share pickups and keep their own score, automatic throws, lamps and Ultra reserves.
- **Three crashes split everyone apart.** The more damaged giant's remaining count carries over when two groups join. Hard impacts and sleigh coal count. Slow scrapes, shielded dashes, snowball hits and smashes through obstacles already hit twice don’t. After splitting, everyone gets 1.5 seconds to get clear.

### King of Christmas

Stay fused with **three or more heads for 10 consecutive seconds**. The crown counts down and the storm starts automatically. You keep your lamps, shots and shields. Extra heads preserve the countdown. Splitting resets it.

Every giant has its own timer, even if all the heads are bots. The countdown continues when a player takes over a bot or leaves the village. Staying fused starts another 10-second countdown when the storm fires. If two giants qualify together, the second storm waits for the first to finish and only fires if the second giant is still together.

The sky goes dark for eight seconds, even if the giant splits. Steer through the snowfall to catch **24 royal presents**. Each one gives every head riding with you **+5** and snow. Blue gifts also grant Overdrive. Normal lamp conversions apply, and missed presents stay on the ground for eight seconds after landing.

The announcer calls **“The King of the Holy Night… descends!”** in Japanese, with the first thunderclap under the opening words. Sleigh bells shake faster and louder, peaking just after the final word. The storm returns to full volume as the echo fades.

Each of the six lightning bolts cracks overhead, followed by rolling thunder. Bolts target rivals ahead or scatter fresh powder along the route if nobody is in range. Each rival body launched earns **+3 for each original head**, even after a split. The results screen totals your gift and lightning bonuses separately.

### Japanese callouts

Each round opens with 行くぞ！ (Let's go!). The announcer calls out the head count on fusion, from 二体合体 to 七体合体. Each move has a Japanese title and an English caption. Effects quiet down during a call. Repeated attacks are rate-limited. Mute with **M** or the sound button to keep captions only.

Open **How to play** or **Pause** and press **Test voice** to hear the Wrecking Ball shout. **Announcer** is the default. The game plays the same bundled Japanese clips during a round and in the preview, through the sound effects output. **Device** requests the browser's local Japanese voice and falls back to Announcer if unavailable, stalled or rejected. **Arcade** creates a robot voice in the browser.

The 14 clips use [HTS Voice Mei](https://www.mmdagent.jp/) from the MMDAgent Project Team, © 2009–2013 Nagoya Institute of Technology, Department of Computer Science, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Slush uses original lines, adjusted pitch and timing, compression and an echo on Wrecking Ball and King of Christmas. The game ships the rendered sound only. To regenerate the clips, install `pyopenjtalk-plus==0.4.1.post8`, NumPy and SciPy in a Python environment and run `python3 scripts/announcer.py`. The normal build needs none of those packages.

| Move | Call | Reading |
| --- | --- | --- |
| King of Christmas | 聖夜の王、降臨！ | Seiya no ō, kōrin! |
| Giant Leap | 流星落とし | Ryūsei otoshi |
| Wrecking Ball | リーローーイ！ジェンキーーンス！ | Leroy Jenkins! |
| Overdrive | 神速 | Shinsoku |
| Thundersnow | 雷神降臨 | Raijin kōrin |
| Blizzard | 吹雪乱舞 | Fubuki ranbu |
| Dash Shield | 氷の鎧 | Kōri no yoroi |

## Mobile steering

Choose a control on the title screen or in **Pause**. **Swipe** and **Stick** work at any angle without asking for motion access.

**Camera distance** works with every steering mode. Pinch two fingers together on the playfield to pull the camera back, or spread them apart to bring it closer. Lift both fingers to finish. The setting lasts across rounds until you reload. The camera still makes room for giant crews and jumps.

- **Auto** is the default on supported touchscreens. Hold your phone comfortably and tap **Play** or **Free roam**. Allow motion access if prompted. Calibration happens before joining. The solo clock waits for calibration. Starting at 65° from flat, screen facing up, Auto picks Swipe. This includes holding the phone upright or above you in bed. A flatter grip selects Tilt. Auto checks again on Resume or when Tilt recalibrates. Steering and braking never change modes on their own.
- **Swipe** anywhere on the playfield with either thumb. Flick up once to cruise. Swipe left or right for a short turn, or hold the drag to keep turning. Tap the playfield to coast. Swipe down to brake to a stop or hold down to reverse. The lower-left indicator shows the current action. You can still tap Dash or Ultra with your other thumb.
- **Tilt** learns your grip in portrait or landscape. Tip the top edge down to accelerate or dip either side to turn. Return to neutral to coast or tilt back to brake and hold to reverse. Tap **Recenter** to set a new neutral grip. Slush also centers on rotation and Resume.
- **Stick** lets you drag to steer and pull back to brake or reverse. Slush switches to Stick if permission is denied or motion readings fail.

Motion controls use `DeviceOrientationEvent` locally over HTTPS. Slush stops listening when it selects Swipe or leaves play. Tilt has a 3° dead zone. A 6° lean gives quarter steering and 15° gives full steering. Sideways motion uses 40 ms smoothing. Forward tilt and braking use 65 ms. Weight, ice and crew steering still apply to all controls.

## Lamps, gifts and Ultras

Auto-aim prioritizes the first nearby obstacle in your path, including in reverse. It accounts for your speed, the width of your snowman and whether a jump will carry you over the obstacle. With a clear route, shots go to nearby rivals first, then other scenery.

**Giant volleys** cluster around the priority target, with the occasional snowball flying wide. Each head keeps its own firing rate. Shots spread left and right around the predicted aim point, following a Gaussian distribution with a standard deviation of 3° for a pair. Each additional head adds 1°, up to 8° for seven heads. Solo shots stay on aim.

**Two hits** soften an obstacle. If you’re big enough to smash it, you can drive through without losing snow, lamps or a giant’s crash allowance. **Three hits** trigger a snow shower and clear an obstacle in your path at any level. Scenery off your route still sheds snow and stays standing. Cleared obstacles return after 29 seconds once the area is clear.

Steer with the mouse, WASD, arrow keys, swipes, tilt or the touch stick. Hold **S**, **↓**, pull the stick back or point below your skater to brake. Keep holding to reverse at up to 5.5 m/s. The camera stays facing forward. Weight and ice still affect turning and stopping. The ring on the map follows your next pickup. Use Tab or tap the map for a larger view.

- Fill your lamp rack, then collect a street or sleigh gift. The rack holds one lamp at levels 1–2, two at levels 3–4 and three at level 5.
- **Blue gifts** with double chevrons give six seconds of Overdrive for extra speed and faster throws. With full lamps they also trade one lamp for **three dash shields**. Other gifts trade one lamp for **15 Blizzard shots** with a full rack. The game checks the rack before gift growth. Stored shots and shields survive crashes, coal and the end of Overdrive.
- Press **Space** or tap **Ultra** to enable both reserves. Press again to save both. Emptying one leaves the other enabled. Emptying both switches Ultra off until you turn it back on.
- **Dash** with Shift, right-click or the lightning button. With Ultra on, each successful dash spends one available shield for invulnerability during the 0.31-second burst. Ordinary dashes already dodge incoming shots and coal. Shielded dashes also pass through rivals and smash eligible obstacles without losing snow or lamps. Higher-level obstacles still block solo skaters. Dash cooldown and rejected attempts cost no charges.
- With Ultra on and shots available, each regular throw becomes a Blizzard. A charged Wrecking Ball takes priority and costs no ammo. Each skater fires up to five shots per second, or nine with Overdrive. One lamp supplies three seconds of continuous Blizzard fire at the normal rate.
- Each Blizzard tags rivals within 12 metres of impact for 5 points each and shakes snow from up to three nearby objects. Look for crowds near buildings or trees.

## Compare routes and inventory use

Run `node scripts/playtest.mjs` to compare four strategies across 20 seeded Village rounds each. Use `node scripts/playtest.mjs 3` for a quick check. The first two strategies are idle and holding W. The other two steer toward the map ring with W, A and D. One saves both reserves. The other switches Ultra on as soon as either reserve is stocked and dashes when a shield is available and the skater is on the ground.

The benchmark runs the game loop at a simulated 60 fps and 1280 × 720 with painting and audio disabled. It counts outright wins and rounds with at least one King of Christmas storm (`stormRounds`). The other columns report median scores, pickups, conversions, Blizzard shots, shielded dashes and hits. Gift counts include sleigh drops. All strategies start from the same seeds, but game events can change later random draws and routes. Test with people separately to evaluate handling and timing.

## Build the container locally

From the repository root, run `make image` or `make build`. Docker Buildx builds once and loads both the configured tag and `latest` locally. The defaults are `slush:7.0.0` and `slush:latest` for Linux AMD64. The Docker build needs access to the Go and Node.js base images and the pinned Go module. It runs independently of your Kubernetes cluster and local Go installation. For a native Apple Silicon build, use `make build PLATFORM=linux/arm64`. The separate `make push` target builds once and publishes both tags to the same repository.

```sh
make build
docker run --rm -p 127.0.0.1:5154:5154 -v slush-feedback:/data slush:7.0.0
```

Open [the game](http://127.0.0.1:5154/). Check [readiness](http://127.0.0.1:5154/readyz) to confirm that the process can write to the feedback volume. The inbox stays on the container's loopback interface.

## Build and deploy

The Dockerfile uses a native Go build stage to cross-compile for `PLATFORM`, which defaults to `linux/amd64`. The runtime image contains the static Go binary, Node.js 22 and the browser files. The process runs as UID and GID 10001.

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
- Port 5154 serves the game, the `/api/village` WebSocket, `/api/leaderboard`, `POST /api/feedback`, `/healthz` and `/readyz`. The leaderboard accepts nickname changes and returns standings. The server calculates scores at the end of each round.
- The feedback form sends a random submission ID, mode, vote, topic and note only when the player submits. The server adds a build tag and timestamp. Retries reuse the same ID. The whole instance accepts up to 60 new responses per minute and 500 per hour.
- The inbox listens on `127.0.0.1:9090` inside the pod. It relies on local access and Kubernetes permissions to port-forward. Anyone who can forward into the pod or read the volume can read responses. Keep the inbox out of the Service and Ingress.
- One replica writes `/data/leaderboard.json` and one JSON file per feedback response on the 1 GiB `slush-feedback` claim. The leaderboard holds up to 4,096 browser profiles. Back up this claim before deleting it. The deployment uses `Recreate` to avoid simultaneous writers, so updates briefly interrupt service.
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
