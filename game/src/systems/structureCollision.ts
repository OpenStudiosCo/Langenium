/**
 * Overworld flight collision against outdoor structures.
 *
 * Hangar walking stays on authored AABBs in World.checkHangarCollisions.
 * Outdoor solids use mesh raycasts: the client registers a probe, this module
 * owns propose → test → commit/reject.
 */

import { Vec3 } from '../types';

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

export default class StructureCollision {

    private raycast: StructureRaycast | null = null;

    /**
     * Client wires Three.js mesh raycasts here. Game never imports three.
     */
    setRaycast( raycast: StructureRaycast | null ) {
        this.raycast = raycast;
    }

    hasRaycast() {
        return typeof this.raycast === 'function';
    }

    /**
     * True when the segment from → to strikes a registered solid.
     */
    segmentBlocked( from: Vec3, to: Vec3 ): boolean {
        if ( ! this.raycast ) {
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
        const hit = this.raycast( from, direction, distance + RAY_SLACK );
        return !!( hit && hit.distance <= distance + RAY_SLACK );
    }

    /**
     * Aircraft path: centre ray plus small hull offsets, then commit or reject.
     */
    resolveMove( mover: FlightMover ): boolean {
        if ( ! mover || ! mover.position || ! mover.nextPosition ) {
            return false;
        }

        if ( this.moveBlocked( mover ) ) {
            this.rejectMove( mover );
            return false;
        }

        if ( typeof mover.commitNextPosition === 'function' ) {
            mover.commitNextPosition();
        }
        return true;
    }

    /**
     * Centre segment plus lateral / vertical offset rays from the hull halfSize.
     */
    moveBlocked( mover: FlightMover ): boolean {
        const from = mover.position;
        const to = mover.nextPosition;
        if ( this.segmentBlocked( from, to ) ) {
            return true;
        }

        // Prefer authored aircraft halfSize when present.
        const halfSize = mover.aabb && mover.aabb.halfSize
            ? mover.aabb.halfSize
            : { x: 6, y: 3, z: 10 };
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

    /**
     * NPC / free-position path: if next is blocked from last, keep last.
     */
    resolvePositions( last: Vec3, next: Vec3 ): boolean {
        return ! this.segmentBlocked( last, next );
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

}
