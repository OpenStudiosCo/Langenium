/**
 * Defensive countermeasures — shared by player and AI aircraft.
 *
 * Deploys short-lived decoy beacons that divert nearby hostile seekers.
 */

import DecoyBeacon, {
    DEFAULT_DECOY_CONFIG,
} from '../objects/projectiles/decoyBeacon.ts';
import type { DecoyConfig } from '../objects/projectiles/decoyBeacon.ts';
import {
    cross,
    distance,
    normalize,
    vec3,
} from '../combat/vectors.ts';
import type { Vec3 } from '../combat/vectors.ts';
import {
    isHostileMissile,
    missileEligibleForDivert,
    missilesTargeting,
} from '../combat/threats.ts';
import { emitCombatEvent } from '../combat/events.ts';
import { combatantDisplayName } from '../combat/naming.ts';
export type CountermeasureConfig = {
    maxCharges: number;
    cooldownMs: number;
    decoy: DecoyConfig;
};

export const DEFAULT_COUNTERMEASURE_CONFIG: CountermeasureConfig = {
    maxCharges: 3,
    cooldownMs: 3500,
    decoy: { ...DEFAULT_DECOY_CONFIG },
};

export type DeployResult = {
    decoy: DecoyBeacon;
    diverted: number;
};

let decoySerial = 0;

export { missileEligibleForDivert };

export default class Countermeasures {

    public mesh: any;
    public config: CountermeasureConfig;
    public charges: number;
    public lastDeployAt: number = -Infinity;
    public decoys: DecoyBeacon[] = [];
    /** Last deploy outcome for HUD / diagnostics. */
    public lastDeployResult: DeployResult | null = null;

    constructor( mesh: any, config: Partial<CountermeasureConfig> = {} ) {
        this.mesh = mesh;
        this.config = {
            ...DEFAULT_COUNTERMEASURE_CONFIG,
            ...config,
            decoy: {
                ...DEFAULT_DECOY_CONFIG,
                ...( config.decoy || {} ),
            },
        };
        this.charges = this.config.maxCharges;
    }

    public cooldownRemaining( now: number ): number {
        const elapsed = now - this.lastDeployAt;
        if ( elapsed >= this.config.cooldownMs ) {
            return 0;
        }
        return this.config.cooldownMs - elapsed;
    }

    public canDeploy( now: number ): boolean {
        return this.charges > 0 && this.cooldownRemaining( now ) <= 0;
    }

    /**
     * Deploy a decoy that ejects away from the aircraft, then divert nearby hostiles.
     *
     * Consumes a charge only when the decoy is successfully created.
     */
    public deploy( now: number, activeMissiles: any[] = [], deltaHint: number = 1 / 60 ): DeployResult | null {
        if ( ! this.canDeploy( now ) || ! this.mesh || ! this.mesh.position ) {
            return null;
        }

        const origin = vec3(
            this.mesh.position.x,
            this.mesh.position.y,
            this.mesh.position.z
        );
        const velocity = this.computeEjectVelocity( activeMissiles );
        // Seed slightly off the hull so the beacon is not buried in the mesh.
        const start = vec3(
            origin.x + velocity.x * 0.05,
            origin.y + velocity.y * 0.05 + 1.5,
            origin.z + velocity.z * 0.05
        );

        decoySerial += 1;
        const decoy = new DecoyBeacon(
            'decoy-' + decoySerial,
            start,
            velocity,
            this.mesh,
            now,
            this.config.decoy
        );

        this.charges -= 1;
        this.lastDeployAt = now;
        this.decoys.push( decoy );

        // Nudge once so seekers see an offset immediately.
        decoy.simulate( Math.max( deltaHint, 0.05 ) );

        const diverted = this.divertNearbyMissiles( decoy, activeMissiles, now );
        const result = { decoy, diverted };
        this.lastDeployResult = result;

        emitCombatEvent( 'countermeasure_deployed', {
            decoyId: decoy.id,
            diverted,
            charges: this.charges,
            ownerName: combatantDisplayName( this.mesh ),
        }, now );

        return result;
    }

    /**
     * Eject sideways relative to the nearest inbound threat, or along craft −Z.
     */
    public computeEjectVelocity( activeMissiles: any[] = [] ): Vec3 {
        const speed = this.config.decoy.ejectSpeed || DEFAULT_DECOY_CONFIG.ejectSpeed;
        const inbound = missilesTargeting( this.mesh, activeMissiles );
        let dir = vec3( 0, 0.35, -1 );

        if ( inbound.length > 0 ) {
            let nearest = inbound[ 0 ];
            let best = Infinity;
            for ( let i = 0; i < inbound.length; i++ ) {
                const missile = inbound[ i ];
                const pos = ( missile.userData && missile.userData.object && missile.userData.object.position )
                    || missile.position;
                const d = distance( pos, this.mesh.position );
                if ( d < best ) {
                    best = d;
                    nearest = missile;
                }
            }
            const mpos = ( nearest.userData && nearest.userData.object && nearest.userData.object.position )
                || nearest.position;
            const approach = normalize( vec3(
                this.mesh.position.x - mpos.x,
                this.mesh.position.y - mpos.y,
                this.mesh.position.z - mpos.z
            ) );
            let side = cross( approach, vec3( 0, 1, 0 ) );
            if ( side.x * side.x + side.y * side.y + side.z * side.z < 1e-6 ) {
                side = cross( approach, vec3( 1, 0, 0 ) );
            }
            side = normalize( side );
            // Sideways + slightly up + a touch past the approach so the missile must turn off the aircraft.
            dir = normalize( vec3(
                side.x * 0.85 + approach.x * 0.25,
                0.45,
                side.z * 0.85 + approach.z * 0.25
            ) );
        }
        else if ( this.mesh.rotation && typeof this.mesh.rotation.y === 'number' ) {
            // Craft local −Z in XZ.
            const heading = this.mesh.rotation.y;
            dir = normalize( vec3( -Math.sin( heading ), 0.35, -Math.cos( heading ) ) );
        }

        return vec3( dir.x * speed, dir.y * speed, dir.z * speed );
    }

    /**
     * Retarget hostile missiles seeking this aircraft within divert range of the decoy.
     */
    public divertNearbyMissiles( decoy: DecoyBeacon, activeMissiles: any[] = [], now: number = 0 ): number {
        let diverted = 0;
        for ( let i = 0; i < activeMissiles.length; i++ ) {
            const missile = activeMissiles[ i ];
            const projectile = missile && missile.userData && missile.userData.object;
            if ( ! projectile || typeof projectile.divertTo !== 'function' ) {
                continue;
            }

            // Already on a decoy — leave it.
            if ( projectile.decoy ) {
                continue;
            }

            const seekingThis = projectile.originalTargetMesh === this.mesh
                || projectile.seekMesh === this.mesh
                || missile.userData.destMesh === this.mesh;

            const hostile = isHostileMissile( missile, this.mesh );
            const missilePos = projectile.position || missile.position;
            if ( ! missilePos ) {
                continue;
            }

            if ( ! missileEligibleForDivert(
                missilePos,
                decoy.position,
                decoy.divertRange,
                seekingThis,
                hostile
            ) ) {
                continue;
            }

            const changed = projectile.divertTo( decoy, now );
            if ( ! changed ) {
                continue;
            }

            decoy.markAttracted( now );
            diverted += 1;

            const originMesh = missile.userData && missile.userData.originMesh;
            emitCombatEvent( 'missile_diverted', {
                decoyId: decoy.id,
                missileId: missile.uuid || null,
                distance: distance( missilePos, decoy.position ),
                attackerName: combatantDisplayName( originMesh ),
                defenderName: combatantDisplayName( this.mesh ),
            }, now );
        }
        return diverted;
    }

    /**
     * Advance decoy drift and expire finished beacons.
     */
    public update( now: number, deltaSeconds: number = 1 / 60 ): DecoyBeacon[] {
        const expired = [];
        const living = [];
        for ( let i = 0; i < this.decoys.length; i++ ) {
            const decoy = this.decoys[ i ];
            if ( decoy.isAlive( now ) ) {
                decoy.simulate( deltaSeconds );
                living.push( decoy );
            }
            else {
                // Intercept already called expire() — do not also emit decoy_expired.
                const wasIntercepted = decoy.expired;
                decoy.expire();
                if ( ! wasIntercepted ) {
                    emitCombatEvent( 'decoy_expired', { decoyId: decoy.id }, now );
                }
                expired.push( decoy );
            }
        }
        this.decoys = living;
        return expired;
    }

    /**
     * Restore charges and abandon live decoys (e.g. on death).
     *
     * Expires each beacon and returns them so the caller can dispose presentation.
     * Does not emit decoy_expired — death cleanup is not a natural lifetime end.
     */
    public resetCharges(): DecoyBeacon[] {
        const abandoned = [];
        for ( let i = 0; i < this.decoys.length; i++ ) {
            const decoy = this.decoys[ i ];
            if ( ! decoy.expired ) {
                decoy.expire();
            }
            abandoned.push( decoy );
        }
        this.charges = this.config.maxCharges;
        this.lastDeployAt = -Infinity;
        this.decoys = [];
        this.lastDeployResult = null;
        return abandoned;
    }

}
