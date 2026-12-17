/**
 * Missiles system
 *
 * World-owned live registry for missile projectiles. Advances seekers in the
 * simulation loop; the client only presents meshes, trails and explosions.
 */

import MissileProjectile from '../../objects/projectiles/missile.ts';
import { normalize, sub, vec3 } from '../../math.ts';
import type { Vec3 } from '../../math.ts';

export type MissileLaunchArgs = {
    originMesh: any;
    origin: Vec3 | { x: number; y: number; z: number };
    destMesh: any;
    dest: Vec3 | { x: number; y: number; z: number };
    now: number;
};

export type MissileEndedEntry = {
    projectile: MissileProjectile;
    hit: boolean;
    expired: boolean;
    targetDestroyed: boolean;
};

export default class Missiles {

    /**
     * Authoritative live projectiles.
     */
    public active: MissileProjectile[] = [];

    /**
     * Projectiles removed during the most recent update (for client VFX).
     */
    public lastEnded: MissileEndedEntry[] = [];

    /**
     * Register and launch a seeker. Presentation is attached by the client.
     */
    launch( args: MissileLaunchArgs ): MissileProjectile | null {
        if ( ! args || ! args.originMesh || ! args.destMesh ) {
            return null;
        }

        const origin = vec3( args.origin.x, args.origin.y, args.origin.z );
        const dest = vec3( args.dest.x, args.dest.y, args.dest.z );
        let initialDir = normalize( sub( dest, origin ) );
        if ( ! initialDir || ( initialDir.x === 0 && initialDir.y === 0 && initialDir.z === 0 ) ) {
            initialDir = vec3( 0, 0, -1 );
        }

        const projectile = new MissileProjectile( null );
        projectile.launch( origin, initialDir, args.destMesh, args.now );
        this.active.push( projectile );
        return projectile;
    }

    getActive(): MissileProjectile[] {
        return this.active;
    }

    /**
     * Advance all live seekers: simulate, fuse, expire, cascade target-lost.
     */
    update( deltaSeconds: number = 1 / 60, now: number = 0 ): void {
        this.lastEnded = [];

        let dt = deltaSeconds;
        if ( ! dt || dt <= 0 ) {
            dt = 1 / 60;
        }
        if ( dt > 0.05 ) {
            dt = 0.05;
        }

        const clock = typeof now === 'number' && now > 0
            ? now
            : ( typeof performance !== 'undefined' ? performance.now() : Date.now() );

        const destroyedTargets = new Set<string>();
        const ending: MissileEndedEntry[] = [];

        for ( let i = 0; i < this.active.length; i++ ) {
            const projectile = this.active[ i ];
            const sim = projectile.simulate( dt, clock );

            let hit = false;
            let targetDestroyed = false;
            if ( ! sim.expired ) {
                [ hit, targetDestroyed ] = projectile.hitCalculation();
            }

            if ( targetDestroyed && projectile.originalTargetMesh && projectile.originalTargetMesh.uuid ) {
                destroyedTargets.add( projectile.originalTargetMesh.uuid );
            }

            if ( sim.expired || hit ) {
                ending.push( {
                    projectile,
                    hit: !! hit,
                    expired: !! sim.expired,
                    targetDestroyed: !! targetDestroyed,
                } );
            }
        }

        for ( let i = 0; i < ending.length; i++ ) {
            this.removeProjectile( ending[ i ].projectile );
            this.lastEnded.push( ending[ i ] );
        }

        // Destroy remaining missiles still headed at killed aircraft.
        destroyedTargets.forEach( ( uuid ) => {
            this.endTargeting( uuid );
        } );
    }

    /**
     * End seekers pursuing a destroyed aircraft mesh.
     */
    endTargeting( targetMeshUuid: string ): void {
        if ( ! targetMeshUuid ) {
            return;
        }

        for ( let i = this.active.length - 1; i >= 0; i-- ) {
            const projectile = this.active[ i ];
            const seekMesh = projectile.getSeekMesh
                ? projectile.getSeekMesh()
                : null;
            const seekingUuid = seekMesh && seekMesh.uuid;
            const originalUuid = projectile.originalTargetMesh
                && projectile.originalTargetMesh.uuid;
            const stillOnOriginal = originalUuid === targetMeshUuid && ! projectile.decoy;

            if ( seekingUuid === targetMeshUuid || stillOnOriginal ) {
                this.active.splice( i, 1 );
                this.lastEnded.push( {
                    projectile,
                    hit: false,
                    expired: true,
                    targetDestroyed: true,
                } );
            }
        }
    }

    removeProjectile( projectile: MissileProjectile ): void {
        const index = this.active.indexOf( projectile );
        if ( index >= 0 ) {
            this.active.splice( index, 1 );
        }
    }

}
