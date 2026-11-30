# Combat mechanics — missile evasion and countermeasures

Shared game-core rules used by player and AI aircraft. Client code presents state and input only.

## Missile guidance

Configured in [`missileConfig.ts`](missileConfig.ts); simulated by [`objects/projectiles/missile.ts`](../objects/projectiles/missile.ts).

| Parameter | Default | Meaning |
|---|---|---|
| `minSpeed` / `maxSpeed` | 60 / 300 u/s | Coast → boost speed |
| `boostMs` | 2000 | Time to reach max speed |
| `maxTurnRate` | 1.85 rad/s | Seeker heading change limit |
| `trackRange` | 2500 | Beyond this, missile coasts |
| `hitRadius` | 5 | Proximity fuse |
| `lifetimeMs` | 10000 | Self-destruct |
| `damagePoints` | 20 | Warhead damage |

Evasion emerges from turn-rate limits versus aircraft manoeuvre. After an overshoot the seeker may reacquire inside `trackRange`.

## Countermeasures

[`systems/countermeasures.ts`](../systems/countermeasures.ts) + [`objects/projectiles/decoyBeacon.ts`](../objects/projectiles/decoyBeacon.ts).

| Parameter | Default | Meaning |
|---|---|---|
| `maxCharges` | 3 | Deploys per life |
| `cooldownMs` | 3500 | Between successful deploys |
| `decoy.lifetimeMs` | 5500 | Beacon duration |
| `decoy.divertRange` | 900 | Hostile seekers within this range of the decoy retarget |
| `decoy.ejectSpeed` | 55 u/s | Launch velocity away from the aircraft |

Deploy consumes a charge only when a decoy is created. The beacon **ejects** from the craft and drifts while seekers that pass eligibility (`missileEligibleForDivert`) physically retarget it. Friendly missiles are not diverted. When the decoy expires, seekers resume the original aircraft target.

### Observability

Game core emits events via [`events.ts`](events.ts). The client drains them each frame for HUD toasts and the session **Combat** game-log tab.

| Event | Meaning |
|---|---|
| `countermeasure_deployed` | Decoy created (`payload.diverted` = count pulled immediately) |
| `missile_diverted` | A seeker actually changed guidance onto a decoy |
| `decoy_intercepted` | Missile proximity-fused on the decoy |
| `decoy_expired` | Lifetime ended (not logged; HUD silent) |
| `missile_hit` | Warhead applied hull damage (`payload.damage`, names) |
| `aircraft_destroyed` | Hit points reached zero |
| `aircraft_respawned` | Craft restored (`location`: `start` or `hangar`) |

HUD shows `MISSILE DIVERTED` only on `missile_diverted` (not merely on deploy). Deploy without pulls shows `COUNTERMEASURE DEPLOYED`.

Combat log lines (examples): “Player missile hits Pirate One doing 20 hull damage”, “Player missile intercepted by Pirate One beacon”, “Pirate One destroyed by Player”, “Player returned to hangar”.

Dev diagnostics: `l.config.settings.debugCombat = true` logs inbound seeker state. Force AI decoys: `l.config.settings.forceAiCountermeasures = true`.

Player: **C** / touch **CM**.

## Enemy AI

Pirates use the same `deployCountermeasure()` path with reaction delay and chance (`forceAiCountermeasures` bypasses chance). Short YUKA flee window, then resume patrol/pursuit.

## Architecture notes for #67

- Overlay ammunition modifiers onto `MissileConfig` (`trackRange`, `maxTurnRate`).
- Keep guidance and divert rules in the game core.
- Point-defence should retarget or destroy seekers through the same divert/intercept paths.
