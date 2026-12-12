/**
 * Shared threat queries for player HUD and AI defence.
 */

import { distance } from '../math.ts';
import type { Vec3 } from '../math.ts';

/**
 * Resolve a registry entry to the game MissileProjectile (mesh wrapper or projectile).
 */
export function asMissileProjectile( missile ): any | null {
    if ( ! missile ) {
        return null;
    }
    if ( typeof missile.divertTo === 'function' && missile.position ) {
        return missile;
    }
    if ( missile.userData && missile.userData.object ) {
        return missile.userData.object;
    }
    return null;
}

/**
 * Missile position (sim object when present, else mesh.position).
 */
export function missilePosition( missile ): Vec3 | null {
    if ( ! missile ) {
        return null;
    }
    const projectile = asMissileProjectile( missile );
    if ( projectile && projectile.position ) {
        return projectile.position;
    }
    return missile.position || null;
}

/**
 * Nearest missile mesh to a defender mesh (by Euclidean distance).
 */
export function nearestMissileTo( defenderMesh, missiles: any[] = [] ): any | null {
    if ( ! defenderMesh || ! defenderMesh.position || ! missiles || missiles.length === 0 ) {
        return null;
    }

    let best = null;
    let bestDist = Infinity;
    const origin = defenderMesh.position;

    for ( let i = 0; i < missiles.length; i++ ) {
        const missile = missiles[ i ];
        const pos = missilePosition( missile );
        if ( ! pos ) {
            continue;
        }
        const dx = pos.x - origin.x;
        const dy = pos.y - origin.y;
        const dz = pos.z - origin.z;
        const dist = dx * dx + dy * dy + dz * dz;
        if ( dist < bestDist ) {
            bestDist = dist;
            best = missile;
        }
    }
    return best;
}

/**
 * Pure divert eligibility (no mesh graph) — used by countermeasures and tests.
 */
export function missileEligibleForDivert(
    missilePos: Vec3,
    decoyPos: Vec3,
    divertRange: number,
    seekingDefender: boolean,
    hostile: boolean
): boolean {
    if ( ! seekingDefender || ! hostile ) {
        return false;
    }
    return distance( missilePos, decoyPos ) <= divertRange;
}

/**
 * Missiles currently seeking a given aircraft mesh.
 *
 * @param targetMesh Aircraft mesh being pursued.
 * @param activeMissiles Live projectiles or presentation meshes from the registry.
 */
export function missilesTargeting( targetMesh, activeMissiles: any[] = [] ): any[] {
    if ( ! targetMesh || ! activeMissiles || activeMissiles.length === 0 ) {
        return [];
    }

    const inbound = [];
    for ( let i = 0; i < activeMissiles.length; i++ ) {
        const entry = activeMissiles[ i ];
        const projectile = asMissileProjectile( entry );
        if ( ! projectile ) {
            continue;
        }

        const mesh = projectile.missileMesh || entry;

        // Prefer guidance original/current seek mesh over stale destMesh.
        const seekMesh = projectile.getSeekMesh
            ? projectile.getSeekMesh()
            : ( mesh && mesh.userData && mesh.userData.destMesh );
        if ( seekMesh === targetMesh ) {
            inbound.push( entry );
            continue;
        }

        // Decoys buy time; seekers reacquire when the beacon dies. Keep the
        // original target threatened so AI defence and HUD warnings stay honest.
        if ( projectile.decoy && projectile.originalTargetMesh === targetMesh ) {
            inbound.push( entry );
        }
    }
    return inbound;
}

/** Per-frame cache so HUD and missile warnings share one inbound scan. */
let _inboundCacheMesh: any = null;
let _inboundCacheActive: any = null;
let _inboundCacheAt: number = -1;
let _inboundCacheResult: any[] = [];

/**
 * Same as missilesTargeting, memoised for one clock sample + registry reference.
 */
export function missilesTargetingCached(
    targetMesh,
    activeMissiles: any[] = [],
    now: number = -1
): any[] {
    if (
        now === _inboundCacheAt
        && targetMesh === _inboundCacheMesh
        && activeMissiles === _inboundCacheActive
    ) {
        return _inboundCacheResult;
    }

    _inboundCacheAt = now;
    _inboundCacheMesh = targetMesh;
    _inboundCacheActive = activeMissiles;
    _inboundCacheResult = missilesTargeting( targetMesh, activeMissiles );
    return _inboundCacheResult;
}

/**
 * True when a missile was fired by a hostile relative to the defender.
 */
export function isHostileMissile( missile, defenderMesh ): boolean {
    if ( ! missile || ! defenderMesh ) {
        return false;
    }
    const projectile = asMissileProjectile( missile );
    const mesh = ( projectile && projectile.missileMesh ) || missile;
    const origin = mesh && mesh.userData && mesh.userData.originMesh;
    const originObject = origin && origin.userData && origin.userData.object;
    const defenderObject = defenderMesh.userData && defenderMesh.userData.object;
    if ( ! originObject || ! defenderObject ) {
        return true;
    }
    if ( ! originObject.hasOwnProperty( 'standing' ) || ! defenderObject.hasOwnProperty( 'standing' ) ) {
        return true;
    }
    return originObject.standing !== defenderObject.standing;
}
