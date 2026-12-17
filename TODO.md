# Slush TODO

## Village playtest · December 17, 2026

- [ ] **Playtest routes and Ultra timing.** Skydive won 753–168 before automatic throws became universal. Compare holding W with steering for gifts. Can new and returning players tell when their lamp rack is full and when an Ultra fires? Compare spending immediately with saving shots for groups of rivals near scenery. Use `node scripts/playtest.mjs` for a repeatable baseline.
- [ ] **Try clearer first rounds.** Test a brief controls preview before the timer starts, larger HUD text and reduced effects during chain reactions. Check whether players can identify hazards and explain score changes.
- [ ] **Check replay value.** Ask returning players what brought them back and whether route or score challenges would give them another goal.

## Mobile controls

- [ ] **Prototype tilt steering** on iOS Safari and Android Chrome. Try it as the primary mobile control scheme, with the touch joystick available by choice or when sensors are unavailable.
  - Use `DeviceOrientationEvent`. Request permission from a tap when required. If permission is denied or no usable readings arrive, keep touch controls active.
  - Calibrate neutral at the start of play. Account for portrait and landscape orientation and let the player recenter.
  - Tilt left or right to steer, forward to accelerate and back to brake. Return to neutral to coast. Keep Ultra and Dash within thumb reach.
  - Start with a ±3° dead zone, full steering at about 25° and light smoothing. Pass steering through the existing mass and ice physics.
  - Test over HTTPS on real phones. Check for jitter, input lag, comfortable thumb reach and control at maximum mass on ice.

## Icecream ingress

- [ ] **Verify client IPs and per-player rate limits.** The shared MetalLB Service uses `externalTrafficPolicy: Cluster`. Keep shared limits for the friends beta. Later, compare requests from two external networks in the controller logs and verify which addresses Slush receives. Only configure `trustedProxyCIDRs` after confirming the proxy overwrites `X-Real-IP` with a verified client address.
- [ ] **Replace the retired ingress-nginx controller.** Icecream runs community ingress-nginx v1.12.1 in `infra`. Review outstanding security fixes and plan a cluster-wide migration to a maintained controller. Inventory affected hosts and annotations, test TLS issuance, routing and Slush’s NetworkPolicy alongside the existing controller, and prepare a rollback before switching traffic.
