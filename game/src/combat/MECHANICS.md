# Combat mechanics — missile evasion and countermeasures

Shared game-core rules used by player and AI aircraft.

**Ownership split:** Guidance, divert, damage and charge/cooldown rules live in the game core. Flight uses **client prediction + World authority**: both integrate `move()` from the same snapshot; only World runs structure resolve. Presentation soft-corrects toward authority when poses drift (`flightReconcile.ts`) — same idea as multiplayer latency reconciliation. Client writes `aircraft.controls`; mesh reads `presentPosition` / `presentRotation`. Actor systems (scanners, weapons, countermeasures) advance on the World flight step via injected `combatPorts`.

The client still owns the **missile/decoy projectile tick** (calling `simulate` / `hitCalculation`), the live missile registry, decoy mesh presentation, and end-of-life mesh disposal. Presentation must not write seeker identity — that stays in `divertTo` / `resumeOriginalTarget` / `getSeekMesh`.

Sensor **overlays** (HUD/map/sensors modal) are client presentation over the shared game scanners subsystem; they must not mutate world state.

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

Deploy consumes a charge only when a decoy is created. The beacon **ejects** from the craft and drifts while seekers that pass eligibility (`missileEligibleForDivert`) physically retarget it. Friendly missiles are not diverted.

**Reacquisition (intentional):** when a decoy expires before intercept, the seeker resumes the original aircraft. Decoys do **not** cancel missiles — they buy time, force a heading change, and hope for a beacon hit or an overshoot after the turn. Turn limits often make a late reacquire miss if the craft keeps manoeuvring, but a slow or stationary craft can still be hit after reacquire. Do not treat diversion alone as survival.

### Observability

Game core emits events via [`events.ts`](events.ts). The client drains them each frame for HUD toasts and the session **Combat** game-log tab.

| Event | Meaning |
|---|---|
| `countermeasure_deployed` | Decoy created (`payload.diverted` = count pulled immediately) |
| `missile_diverted` | A seeker actually changed guidance onto a decoy |
| `missile_reacquired` | Decoy expired; seeker resumed the original aircraft |
| `decoy_intercepted` | Missile proximity-fused on the decoy (neutralised) |
| `decoy_expired` | Beacon lifetime ended with no intercept (not emitted after `decoy_intercepted`; HUD silent) |
| `missile_hit` | Warhead applied hull damage (`payload.damage`, names) |
| `missile_expired` | Lifetime ended without a hit (miss) |
| `aircraft_destroyed` | Hit points reached zero |
| `aircraft_respawned` | Craft restored (`location`: `start` or `hangar`) |

HUD shows `MISSILE DIVERTED` only on `missile_diverted` (not merely on deploy). Deploy without pulls shows `COUNTERMEASURE DEPLOYED`. Reacquire / expire go to the combat log only (no toast spam).

Combat log lines (examples): “Player missile hits Pirate One doing 20 hull damage”, “Player missile intercepted by Pirate One beacon”, “Player missile reacquired Pirate One”, “Player missile missed Pirate One”.

Dev diagnostics: `l.config.settings.debugCombat = true` logs inbound seeker state. Force AI decoys: `l.config.settings.forceAiCountermeasures = true`.

Player: **C** / touch **CM**.

## Enemy AI

Pirates use the same `deployCountermeasure()` path with reaction delay and chance (`forceAiCountermeasures` bypasses chance). Under threat they briefly **Seek** a lateral break point (perpendicular to the inbound bearing) so limited-turn seekers must yaw, then resume patrol/pursuit.

`missilesTargeting` still counts seekers diverted onto a decoy as threats to the original craft, because those seekers will reacquire when the beacon dies.

## Architecture notes for #67

- Overlay ammunition modifiers onto `MissileConfig` (`trackRange`, `maxTurnRate`).
- Keep guidance and divert rules in the game core.
- Point-defence should retarget or destroy seekers through the same divert/intercept paths.

## Follow-up — World-owned projectile authority

Not done in the combat-systems remediation. Next intentional step:

1. Move authoritative missile/decoy `simulate` + registry onto World (or a World-owned combat system); client becomes presenter only.
2. Replace the module-global combat event bus with a per-World (or per-instance) queue.
3. Server parity beyond `commitNextPosition` — host the same World flight + combat contracts so multiplayer is not client-authoritative.
