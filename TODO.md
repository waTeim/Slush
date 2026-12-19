# Slush TODO

## Village playtest · December 17, 2026

- [ ] **Playtest routes and Ultra timing.** Skydive won 753–168 before automatic throws became universal. Compare holding W with steering for gifts. Can new and returning players tell when their lamp rack is full and when an Ultra fires? Compare spending immediately with saving shots for groups of rivals near scenery. Use `node scripts/playtest.mjs` for a repeatable baseline.
- [ ] **Try clearer first rounds.** Test a brief controls preview before the timer starts, larger HUD text and reduced effects during chain reactions. Check whether players can identify hazards and explain score changes.
- [ ] **Check replay value.** Ask returning players what brought them back and whether route or score challenges would give them another goal.

## Mobile controls

- [x] **Prototype tilt steering.** Simulated sensor tests cover permission, calibration, rotation, recentering, braking, reverse, ice, mass and fallback.
- [x] **Add Swipe and automatic grip detection.** Auto uses the calibrated phone angle to choose Swipe or Tilt. Players can choose Swipe, Tilt or Stick directly.
- [ ] **Playtest pinch zoom** during Swipe cruise, Tilt steering and giant leaps on real phones. Check that lifting either finger leaves steering alone and that the camera keeps its distance across rounds.
- [ ] **Playtest over HTTPS on real phones** in iOS Safari and Android Chrome. Try playing while reclining. Check the 65° threshold, quick flicks, held turns, tap to coast, braking and reverse. Check the permission prompt, portrait and both landscape grips, steering lag, drift when held steady, and thumb reach for Recenter, Ultra and Dash. Check that the crown countdown is easy to read. Try a full-size giant on Mirror Lake. Check that a steady forward tilt keeps driving and that pausing or rotating never leaves a turn stuck.

## Icecream ingress

- [ ] **Verify client IPs and per-player rate limits.** The shared MetalLB Service uses `externalTrafficPolicy: Cluster`. Keep shared limits for the friends beta. Later, compare requests from two external networks in the controller logs and verify which addresses Slush receives. Only configure `trustedProxyCIDRs` after confirming the proxy overwrites `X-Real-IP` with a verified client address.
- [ ] **Replace the retired ingress-nginx controller.** Icecream runs community ingress-nginx v1.12.1 in `infra`. Review outstanding security fixes and plan a cluster-wide migration to a maintained controller. Inventory affected hosts and annotations, test TLS issuance, routing and Slush’s NetworkPolicy alongside the existing controller, and prepare a rollback before switching traffic.
