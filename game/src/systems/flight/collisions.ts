/**
 * Flight collisions
 *
 * Outdoor structure solids today; room for other flight collision kinds later.
 * Hangar walking stays on authored AABBs in World.checkHangarCollisions.
 *
 * Structure path: client registers a mesh raycast probe; this module owns
 * propose → test → commit/reject, with axis slides so a wall contact cannot
 * trap vertical escape (e.g. low-power descent).
 */

import { Vec3 } from '../../types';
import { cloneVec } from '../../math.ts';

export type RayHit = {
    distance: number;
};

/**
 * Cast from origin along a normalised direction up to maxDistance.
 * Returns the nearest hit, or null when clear.
 */
export type StructureRaycast = (
    origin: Vec3,
    direction: Vec3,
    maxDistance: number
) => RayHit | null;

export type FlightMover = {
    position: Vec3;
    nextPosition: Vec3;
    airSpeed?: number;
    verticalSpeed?: number;
    aabb?: { halfSize: Vec3 };
    commitNextPosition?: () => void;
};

const EPSILON = 0.001;
// Nudge past the travelled segment so grazing contacts still register.
const RAY_SLACK = 8;
const DEFAULT_HALF_SIZE: Vec3 = { x: 6, y: 3, z: 10 };

export default class Collisions {

    private structureRaycast: StructureRaycast | null = null;

    /**
     * Client wires Three.js mesh raycasts here. Game never imports three.
     */
    setStructureRaycast( raycast: StructureRaycast | null ) {
        this.structureRaycast = raycast;
    }

    hasStructureRaycast() {
        return typeof this.structureRaycast === 'function';
    }

    /**
     * True when the segment from → to strikes a registered structure solid.
     */
    segmentBlocked( from: Vec3, to: Vec3 ): boolean {
        if ( ! this.structureRaycast ) {
            return false;
        }

        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dz = to.z - from.z;
        const distance = Math.sqrt( dx * dx + dy * dy + dz * dz );
        if ( distance < EPSILON ) {
            return false;
        }

        const inv = 1 / distance;
        const direction = {
            x: dx * inv,
            y: dy * inv,
            z: dz * inv,
        };
        const hit = this.structureRaycast( from, direction, distance + RAY_SLACK );
        return !!( hit && hit.distance <= distance + RAY_SLACK );
    }

    /**
     * Aircraft path: full move, then vertical / horizontal slides if blocked.
     */
    resolveMove( mover: FlightMover ): boolean {
        if ( ! mover || ! mover.position || ! mover.nextPosition ) {
            return false;
        }

        const from = mover.position;
        const proposed = cloneVec( mover.nextPosition );
        const halfSize = ( mover.aabb && mover.aabb.halfSize )
            ? mover.aabb.halfSize
            : DEFAULT_HALF_SIZE;

        if ( ! this.pathBlocked( from, proposed, halfSize, true ) ) {
            this.commit( mover );
            return true;
        }

        // Vertical slide (centre ray only): lets low-power descent clear a wall.
        const vertical = { x: from.x, y: proposed.y, z: from.z };
        if (
            Math.abs( vertical.y - from.y ) > EPSILON
            && ! this.pathBlocked( from, vertical, halfSize, false )
        ) {
            mover.nextPosition.x = vertical.x;
            mover.nextPosition.y = vertical.y;
            mover.nextPosition.z = vertical.z;
            if ( typeof mover.airSpeed === 'number' ) {
                mover.airSpeed = 0;
            }
            this.commit( mover );
            return true;
        }

        // Horizontal slide: keep lateral progress when vertical is blocked.
        const horizontal = { x: proposed.x, y: from.y, z: proposed.z };
        if (
            (
                Math.abs( horizontal.x - from.x ) > EPSILON
                || Math.abs( horizontal.z - from.z ) > EPSILON
            )
            && ! this.pathBlocked( from, horizontal, halfSize, true )
        ) {
            mover.nextPosition.x = horizontal.x;
            mover.nextPosition.y = horizontal.y;
            mover.nextPosition.z = horizontal.z;
            if ( typeof mover.verticalSpeed === 'number' ) {
                mover.verticalSpeed = 0;
            }
            this.commit( mover );
            return true;
        }

        this.rejectMove( mover );
        return false;
    }

    /**
     * Centre segment, optionally plus hull-offset rays.
     * Wall-escape slides use centre-only so offset rays do not poke into the mesh.
     */
    pathBlocked(
        from: Vec3,
        to: Vec3,
        halfSize: Vec3,
        useHullOffsets: boolean
    ): boolean {
        if ( this.segmentBlocked( from, to ) ) {
            return true;
        }

        if ( ! useHullOffsets ) {
            return false;
        }

        const hx = halfSize.x;
        const hy = halfSize.y;
        const hz = halfSize.z * 0.35;

        const offsets = [
            { x: hx, y: 0, z: 0 },
            { x: -hx, y: 0, z: 0 },
            { x: 0, y: hy, z: 0 },
            { x: 0, y: -hy, z: 0 },
            { x: 0, y: 0, z: hz },
            { x: 0, y: 0, z: -hz },
        ];

        for ( let i = 0; i < offsets.length; i++ ) {
            const o = offsets[ i ];
            const a = { x: from.x + o.x, y: from.y + o.y, z: from.z + o.z };
            const b = { x: to.x + o.x, y: to.y + o.y, z: to.z + o.z };
            if ( this.segmentBlocked( a, b ) ) {
                return true;
            }
        }

        return false;
    }

    rejectMove( mover: FlightMover ) {
        if ( typeof mover.airSpeed === 'number' ) {
            mover.airSpeed = 0;
        }
        if ( typeof mover.verticalSpeed === 'number' ) {
            mover.verticalSpeed = 0;
        }
        mover.nextPosition.x = mover.position.x;
        mover.nextPosition.y = mover.position.y;
        mover.nextPosition.z = mover.position.z;
    }

    private commit( mover: FlightMover ) {
        if ( typeof mover.commitNextPosition === 'function' ) {
            mover.commitNextPosition();
        }
    }

}
