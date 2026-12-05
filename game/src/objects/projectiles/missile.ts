/**
 * Missile projectile with limited-turn seeker guidance.
 *
 * Flight rules live here so player and AI share identical behaviour.
 * Tracking-range / turn-rate knobs are ready for ammunition modifiers in #67.
 */

import BaseProjectile from './base.ts';
import DecoyBeacon from './decoyBeacon.ts';
import {
    addScaled,
    copyVec,
    distance,
    normalize,
    rotateToward,
    sub,
    vec3,
} from '../../math.ts';
import type { Vec3 } from '../../math.ts';
import { emitCombatEvent } from '../../combat/events.ts';
import { combatantDisplayName } from '../naming.ts';

export type MissileConfig = {
    damagePoints: number;
    hitRadius: number;
    lifetimeMs: number;
    /** Coast / boost speeds in world units per second. */
    minSpeed: number;
    maxSpeed: number;
    /** Time from launch to reach maxSpeed. */
    boostMs: number;
    /** Maximum heading change rate while seeking (radians per second). */
    maxTurnRate: number;
    /**
     * Maximum distance at which the seeker will actively track.
     * Beyond this the missile coasts on its last heading.
     */
    trackRange: number;
};

/**
 * Defaults tuned so sharp aircraft turns can force an overshoot,
 * while straight-line targets remain vulnerable.
 *
 * Speeds map from the legacy per-frame values (~1–5 u/frame at 60 FPS).
 */
export const DEFAULT_MISSILE_CONFIG: MissileConfig = {
    damagePoints: 20,
    hitRadius: 5,
    lifetimeMs: 10000,
    minSpeed: 60,
    maxSpeed: 300,
    boostMs: 2000,
    maxTurnRate: 1.85,
    trackRange: 2500,
};

export type MissileSimulateResult = {
    expired: boolean;
    /** True when a decoy burned out this step and guidance resumed the original target. */
    reacquired: boolean;
};

export default class MissileProjectile extends BaseProjectile {

    public config: MissileConfig;
    public missileMesh: any;

    public position: Vec3 = vec3();
    /** Unit flight direction (world space). Local −Z on the mesh aligns to this. */
    public direction: Vec3 = vec3( 0, 0, -1 );
    public speed: number = DEFAULT_MISSILE_CONFIG.minSpeed;
    public createdAt: number = 0;

    public originalTargetMesh: any = null;
    public seekMesh: any = null;
    public decoy: DecoyBeacon | null = null;
    public tracking: boolean = true;
    public divertedAt: number = 0;
    public reacquiredAt: number = 0;

    constructor( missileMesh: any = null, config: Partial<MissileConfig> = {} ) {
        super();
        this.missileMesh = missileMesh;
        this.config = { ...DEFAULT_MISSILE_CONFIG, ...config };
    }

    public get damagePoints(): number {
        return this.config.damagePoints;
    }

    /**
     * Initialise guidance from launch pose.
     */
    public launch( origin: Vec3, initialDirection: Vec3, destMesh: any, now: number ): void {
        copyVec( this.position, origin );
        this.direction = normalize( initialDirection );
        this.speed = this.config.minSpeed;
        this.createdAt = now;
        this.originalTargetMesh = destMesh;
        this.seekMesh = destMesh;
        this.decoy = null;
        this.tracking = true;
        this.divertedAt = 0;
        this.reacquiredAt = 0;
    }

    public getSeekMesh(): any {
        if ( this.decoy && this.decoy.mesh ) {
            // Lazy-bind once the client presents the beacon mesh.
            if ( this.seekMesh !== this.decoy.mesh ) {
                this.seekMesh = this.decoy.mesh;
                if ( this.missileMesh && this.missileMesh.userData ) {
                    this.missileMesh.userData.destMesh = this.decoy.mesh;
                }
            }
            return this.decoy.mesh;
        }
        return this.seekMesh;
    }

    public getSeekPosition(): Vec3 | null {
        // Prefer simulated decoy position (drifts in game core) over mesh.
        if ( this.decoy && this.decoy.isAlive( this._nowHint ) ) {
            return this.decoy.position;
        }
        const mesh = this.seekMesh || this.originalTargetMesh;
        if ( mesh && mesh.position ) {
            return mesh.position;
        }
        return null;
    }

    // Updated each simulate() call for decoy lifetime checks without threading now everywhere.
    private _nowHint: number = 0;

    /**
     * Divert seeker onto a decoy beacon (physical retarget, not a cancel).
     *
     * Guidance follows decoy.position even before a presentation mesh exists.
     * Pass the same scene clock used by simulate(); do not fall back to Date.now().
     *
     * @returns true when guidance target actually changed to this decoy.
     */
    public divertTo( decoy: DecoyBeacon, now: number ): boolean {
        if ( ! decoy ) {
            return false;
        }
        if ( this.decoy === decoy ) {
            return false;
        }
        this.decoy = decoy;
        this.seekMesh = decoy.mesh || null;
        if ( decoy.mesh && this.missileMesh && this.missileMesh.userData ) {
            this.missileMesh.userData.destMesh = decoy.mesh;
        }
        this.tracking = true;
        this.divertedAt = now;
        this.reacquiredAt = 0;
        return true;
    }

    public clearSeek(): void {
        this.seekMesh = null;
        this.decoy = null;
        this.tracking = false;
    }

    /**
     * Resume the original aircraft target after a decoy expires.
     * Reacquisition is intentional — decoys buy time and force a turn, they do not cancel seekers.
     */
    private resumeOriginalTarget( now: number, decoyId: string ): boolean {
        const hadOriginal = !! this.originalTargetMesh;
        this.decoy = null;
        this.seekMesh = this.originalTargetMesh;
        this.reacquiredAt = now;

        // Keep client destMesh in sync when a mesh wrapper is present.
        if ( this.missileMesh && this.missileMesh.userData ) {
            this.missileMesh.userData.destMesh = this.originalTargetMesh;
        }

        if ( hadOriginal ) {
            const originMesh = this.missileMesh && this.missileMesh.userData
                ? this.missileMesh.userData.originMesh
                : null;
            emitCombatEvent( 'missile_reacquired', {
                decoyId,
                missileId: this.missileMesh && this.missileMesh.uuid,
                attackerName: combatantDisplayName( originMesh ),
                defenderName: combatantDisplayName( this.originalTargetMesh ),
            }, now );
        }
        return hadOriginal;
    }

    /**
     * Advance guidance and integrate position.
     *
     * @param deltaSeconds Frame time in seconds.
     * @param now Absolute time in ms (same clock as createdAt).
     */
    public simulate( deltaSeconds: number, now: number ): MissileSimulateResult {
        this._nowHint = now;
        let reacquired = false;
        const age = now - this.createdAt;

        if ( this.decoy && ! this.decoy.isAlive( now ) ) {
            const decoyId = this.decoy.id;
            reacquired = this.resumeOriginalTarget( now, decoyId );
        }

        if ( age >= this.config.lifetimeMs ) {
            const originMesh = this.missileMesh && this.missileMesh.userData
                ? this.missileMesh.userData.originMesh
                : null;
            emitCombatEvent( 'missile_expired', {
                missileId: this.missileMesh && this.missileMesh.uuid,
                attackerName: combatantDisplayName( originMesh ),
                defenderName: combatantDisplayName( this.originalTargetMesh ),
                wasDiverted: this.divertedAt > 0,
                reacquiredAt: this.reacquiredAt,
            }, now );
            return { expired: true, reacquired };
        }

        const dt = Math.max( 0, deltaSeconds );
        const boostT = Math.max( 0, Math.min( 1, age / this.config.boostMs ) );
        this.speed = this.config.minSpeed
            + ( this.config.maxSpeed - this.config.minSpeed ) * boostT;

        const seekPos = this.getSeekPosition();
        if ( seekPos && this.tracking ) {
            const range = distance( this.position, seekPos );
            if ( range <= this.config.trackRange ) {
                const desired = normalize( sub( seekPos, this.position ) );
                this.direction = rotateToward(
                    this.direction,
                    desired,
                    this.config.maxTurnRate * dt
                );
            }
            // Beyond trackRange: coast on current heading (supports #67 range mods).
        }

        addScaled( this.position, this.position, this.direction, this.speed * dt );
        return { expired: false, reacquired };
    }

    /**
     * Proximity fuse against the current seek target.
     *
     * @returns [ hit, targetDestroyed ]
     */
    public hitCalculation(): [ boolean, boolean ] {
        const seekPos = this.getSeekPosition();
        if ( ! seekPos ) {
            return [ false, false ];
        }

        const hit = distance( this.position, seekPos ) <= this.config.hitRadius;
        if ( ! hit ) {
            return [ false, false ];
        }

        const originMesh = this.missileMesh && this.missileMesh.userData
            ? this.missileMesh.userData.originMesh
            : null;
        const attackerName = combatantDisplayName( originMesh );

        // Decoy intercept — destroy the beacon, no aircraft damage.
        if ( this.decoy ) {
            const decoyId = this.decoy.id;
            const defenderName = combatantDisplayName( this.decoy.ownerMesh );
            this.decoy.expire();
            emitCombatEvent( 'decoy_intercepted', {
                decoyId,
                missileId: this.missileMesh && this.missileMesh.uuid,
                attackerName,
                defenderName,
            }, this._nowHint );
            return [ true, false ];
        }

        let targetDestroyed = false;
        let appliedDamage = 0;
        const destMesh = this.seekMesh || this.originalTargetMesh;
        if ( destMesh && destMesh.userData && destMesh.userData.object && destMesh.userData.object.damage ) {
            const result = destMesh.userData.object.damage(
                this.config.damagePoints,
                originMesh
            );
            if ( Array.isArray( result ) ) {
                appliedDamage = Number( result[ 0 ] ) || 0;
                targetDestroyed = !! result[ 1 ];
            }
        }

        emitCombatEvent( 'missile_hit', {
            attackerName,
            defenderName: combatantDisplayName( destMesh ),
            damage: appliedDamage,
            destroyed: targetDestroyed,
        }, this._nowHint );

        return [ true, targetDestroyed ];
    }

}
