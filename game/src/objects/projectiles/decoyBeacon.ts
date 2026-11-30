/**
 * Short-lived decoy beacon that can divert missile seekers.
 *
 * Position is simulated in the game core so seekers track the drifting beacon.
 */

import {
    addScaled,
    copyVec,
    vec3,
} from '../../combat/vectors.ts';
import type { Vec3 } from '../../combat/vectors.ts';

export type DecoyConfig = {
    lifetimeMs: number;
    divertRange: number;
    /** Ejection speed away from the aircraft (world units / second). */
    ejectSpeed: number;
};

export const DEFAULT_DECOY_CONFIG: DecoyConfig = {
    lifetimeMs: 5500,
    // Large enough that an inbound missile under the HUD warning can still be pulled.
    divertRange: 900,
    ejectSpeed: 55,
};

export default class DecoyBeacon {

    public id: string;
    public position: Vec3 = vec3();
    public velocity: Vec3 = vec3();
    public createdAt: number = 0;
    public lifetimeMs: number = DEFAULT_DECOY_CONFIG.lifetimeMs;
    public divertRange: number = DEFAULT_DECOY_CONFIG.divertRange;
    public ownerMesh: any = null;
    /** Optional client presentation mesh; guidance follows `position`. */
    public mesh: any = null;
    public expired: boolean = false;
    /** Set when a missile is diverted onto this decoy (client activation flash). */
    public attractPulseAt: number = 0;
    public divertedCount: number = 0;

    constructor(
        id: string,
        position: Vec3,
        velocity: Vec3,
        ownerMesh: any,
        now: number,
        config: Partial<DecoyConfig> = {}
    ) {
        this.id = id;
        copyVec( this.position, position );
        copyVec( this.velocity, velocity );
        this.ownerMesh = ownerMesh;
        this.createdAt = now;
        this.lifetimeMs = config.lifetimeMs !== undefined ? config.lifetimeMs : DEFAULT_DECOY_CONFIG.lifetimeMs;
        this.divertRange = config.divertRange !== undefined ? config.divertRange : DEFAULT_DECOY_CONFIG.divertRange;
    }

    public isAlive( now: number ): boolean {
        return ! this.expired && ( now - this.createdAt ) < this.lifetimeMs;
    }

    public age( now: number ): number {
        return Math.max( 0, now - this.createdAt );
    }

    /**
     * Drift the beacon; velocity decays so it hangs as an energy bloom.
     */
    public simulate( deltaSeconds: number ): void {
        if ( this.expired ) {
            return;
        }
        const dt = Math.max( 0, deltaSeconds );
        addScaled( this.position, this.position, this.velocity, dt );
        const drag = Math.pow( 0.55, dt );
        this.velocity.x *= drag;
        this.velocity.y *= drag;
        this.velocity.z *= drag;
    }

    public markAttracted( now: number ): void {
        this.divertedCount += 1;
        this.attractPulseAt = now;
    }

    public expire(): void {
        this.expired = true;
    }
}
