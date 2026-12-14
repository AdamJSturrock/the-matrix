---
name: Subsystem Proposal
about: Propose a new simulation subsystem or roadmap feature for The Matrix
title: "[Subsystem] "
labels: enhancement
---

## Domain & Goal
What real-world or simulated system does this subsystem model? (e.g. `src/sim/hydrology/`, `src/sim/traffic/`, `src/sim/audio/`)

## Blackboard Contract (`worldState`)
- **Consumes:** (e.g. `worldState.planet.sampleLocalHeight`, `worldState.weather.windVector`, `worldState.astronomy.tideMeters`)
- **Publishes:** (e.g. `worldState.hydrology = { ... }`)
- **HUD Telemetry (`getTelemetry()`):** 2–4 crisp metrics to display in the tactical HUD

## Floating-Origin Placement
Which scene root(s) will this subsystem attach to?
- [ ] `planetRoot` (orbital / global ECEF meters)
- [ ] `localRoot` (street / valley local meters)
- [ ] `telemetryRoot` (camera-relative Float64-anchored moving objects)
- [ ] `skyRoot` (celestial dome)

## Offline-First Plan
If this uses an external API or tile service, how does it fall back cleanly with zero API keys when offline?

## Performance & Licensing
- Estimated GPU / CPU budget:
- Third-party dependencies or datasets (must be MIT / Apache-2.0 / BSD / CC0 / CC-BY):
