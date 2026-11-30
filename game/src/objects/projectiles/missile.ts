/**
 * Missile projectile with limited-turn seeker guidance.
 *
 * Flight rules live here so player and AI share identical behaviour.
 */

import BaseProjectile from './base';
import DecoyBeacon from './decoyBeacon';
import {
    DEFAULT_MISSILE_CONFIG,
    MissileConfig,
} from '../../combat/missileConfig';
import {
    Vec3,
    addScaled,
    copyVec,
    distance,
    normalize,
    rotateToward,
    sub,
    vec3,
} from '../../combat/vectors';
import { emitCombatEvent } from '../../combat/events';
import { combatantDisplayName } from '../../combat/naming';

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

    constructor( missileMesh: any, config: Partial<MissileConfig> = {} ) {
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
    }

    public getSeekMesh(): any {
        if ( this.decoy && this.decoy.mesh ) {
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
     * @returns true when guidance target actually changed to this decoy.
     */
    public divertTo( decoy: DecoyBeacon, now: number = 0 ): boolean {
        if ( ! decoy ) {
            return false;
        }
        if ( this.decoy === decoy ) {
            return false;
        }
        this.decoy = decoy;
        this.seekMesh = decoy.mesh || null;
        this.tracking = true;
        this.divertedAt = now || this._nowHint || Date.now();
        return true;
    }

    public clearSeek(): void {
        this.seekMesh = null;
        this.decoy = null;
        this.tracking = false;
    }

    /**
     * Advance guidance and integrate position.
     *
     * @param deltaSeconds Frame time in seconds.
     * @param now Absolute time in ms (same clock as createdAt).
     */
    public simulate( deltaSeconds: number, now: number ): { expired: boolean } {
        this._nowHint = now;
        const age = now - this.createdAt;
        if ( age >= this.config.lifetimeMs ) {
            return { expired: true };
        }

        if ( this.decoy && ! this.decoy.isAlive( now ) ) {
            // Decoy burned out — resume original target if still present.
            this.decoy = null;
            this.seekMesh = this.originalTargetMesh;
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
        return { expired: false };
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
