/**
 * Client prediction vs World authority — soft pose correction.
 *
 * Both sides integrate the same move(); World alone runs structure resolve.
 * Presentation blends the predicted pose toward authority when they drift
 * (same idea as multiplayer latency reconciliation).
 */

import { Vec3 } from '../types';

export type FlightSnapshot = {
    position: Vec3;
    nextPosition: Vec3;
    rotation: Vec3;
    airSpeed: number;
    verticalSpeed: number;
    capacitor: number;
};

export type FlightPose = {
    position: Vec3;
    rotation: Vec3;
};

/** Below this, treat poses as matched (metres). */
export const RECONCILE_EPSILON = 0.05;
/** Beyond this, hard-snap to authority (metres). */
export const RECONCILE_SNAP = 20;
/** Exponential blend rate toward authority (higher = snappier). */
export const RECONCILE_BLEND = 12;

function copyVec( source: Vec3 ): Vec3 {
    return { x: source.x, y: source.y, z: source.z };
}

export function captureFlightSnapshot( craft: any ): FlightSnapshot {
    return {
        position: copyVec( craft.position ),
        nextPosition: copyVec( craft.nextPosition || craft.position ),
        rotation: copyVec( craft.rotation ),
        airSpeed: craft.airSpeed,
        verticalSpeed: craft.verticalSpeed,
        capacitor: craft.capacitor,
    };
}

export function restoreFlightSnapshot( craft: any, snap: FlightSnapshot ): void {
    craft.position = copyVec( snap.position );
    craft.nextPosition = copyVec( snap.nextPosition );
    craft.rotation = copyVec( snap.rotation );
    craft.airSpeed = snap.airSpeed;
    craft.verticalSpeed = snap.verticalSpeed;
    craft.capacitor = snap.capacitor;
}

export function copyFlightPose( craft: any ): FlightPose {
    return {
        position: copyVec( craft.position ),
        rotation: copyVec( craft.rotation ),
    };
}

/**
 * Blend predicted presentation toward World authority.
 * Returns the pose the client should show this frame.
 */
export function reconcileFlightPose(
    predicted: FlightPose,
    authority: FlightPose,
    deltaSeconds: number
): FlightPose {
    const dx = predicted.position.x - authority.position.x;
    const dy = predicted.position.y - authority.position.y;
    const dz = predicted.position.z - authority.position.z;
    const err = Math.sqrt( dx * dx + dy * dy + dz * dz );

    if ( err <= RECONCILE_EPSILON || err >= RECONCILE_SNAP ) {
        return {
            position: copyVec( authority.position ),
            rotation: copyVec( authority.rotation ),
        };
    }

    const dt = deltaSeconds > 0 ? deltaSeconds : 1 / 60;
    const alpha = 1 - Math.exp( -RECONCILE_BLEND * dt );

    return {
        position: {
            x: predicted.position.x - dx * alpha,
            y: predicted.position.y - dy * alpha,
            z: predicted.position.z - dz * alpha,
        },
        rotation: {
            x: predicted.rotation.x + ( authority.rotation.x - predicted.rotation.x ) * alpha,
            y: predicted.rotation.y + ( authority.rotation.y - predicted.rotation.y ) * alpha,
            z: predicted.rotation.z + ( authority.rotation.z - predicted.rotation.z ) * alpha,
        },
    };
}
