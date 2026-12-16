# SLUSH.EXE

**V6 · Alpine Drift** is the first version preserved in this repository. Develop in
`index.html`, `src/` and `assets/`. The standalone HTML in `dist/` is generated
and can be replaced on every build.

## Run and build

Open `index.html` locally in a browser. Keep the source and asset directories
beside it. For a single file that can be played offline, run these commands from
the repository root with Node.js 20 or newer. No package install is required.

```sh
node --test
node scripts/build.mjs
```

Open `dist/Slush-EXE.html` to play the packaged game. The tests check the bundle,
handling as the snowman grows and a full timed round in the simulation. They do
not check browser graphics, sound or input devices.

## Where to edit

| File | Role |
| --- | --- |
| `index.html` | Title screen, controls, HUD, assets and script order |
| `src/styles.css` | Layout, colors, animations and mobile styles |
| `src/simulation.js` | World layout, physics, skaters, scoring and sleigh passes |
| `src/renderer.js` | Camera, drawing, visual effects, targeting and map |
| `src/terrain.js` | Sky, WebGL terrain and software fallback |
| `src/main.js` | Audio, input, menus, HUD and game loop |
| `assets/` | Original cover, market and village PNGs |
| `scripts/build.mjs` | Offline HTML packager |
| `test/game.test.mjs` | Node tests |

The four scripts share a browser scope. Keep their tags consecutive in
`index.html` and preserve their order. The packager reads those same tags and
inlines the scripts, stylesheet and PNGs. The simulation also exports a
CommonJS interface for tests.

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
