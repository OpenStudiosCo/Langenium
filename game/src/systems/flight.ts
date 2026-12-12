/**
 * Flight system
 *
 * World-owned aircraft simulation: craft registry, per-frame step, control vs
 * steered modes, and collision resolve via Flight.collisions.
 *
 * Stepped from the client frame loop so pose commits stay vsync-aligned.
 * Person / hangar walking stays on World.update.
 */

import Collisions, { StructureRaycast } from './flight/collisions';
import {
    captureFlightSnapshot,
    copyFlightPose,
    reconcileFlightPose,
    restoreFlightSnapshot,
} from './flight/reconcile';

/**
 * Mesh-coupled aircraft advanced by Flight rather than the animation loop.
 * - control: client writes controls; Flight runs move + structure resolve
 * - steered: client/YUKA proposes nextPosition; Flight resolves and commits
 */
export type FlightCraftMode = 'control' | 'steered';

export type FlightCraftEntry = {
    craft: any;
    mode: FlightCraftMode;
    actor: any | null;
};

export default class Flight {

    /**
     * Aircraft registered by the client (Valiant, Raven, …).
     */
    public craft: Map<any, FlightCraftEntry>;

    /**
     * Flight collision probes and resolve (structures today; more later).
     */
    public collisions: Collisions;

    constructor() {
        this.collisions = new Collisions();
        this.craft = new Map();
    }

    /**
     * Client registers Three.js mesh raycasting for outdoor structures.
     */
    setStructureRaycast( raycast: StructureRaycast | null ) {
        this.collisions.setStructureRaycast( raycast );
    }

    /**
     * NPC segment test against the outdoor structure mesh probe.
     */
    segmentHitsStructure( from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number } ) {
        if ( ! this.collisions.hasStructureRaycast() ) {
            return false;
        }
        return this.collisions.segmentBlocked( from, to );
    }

    /**
     * Register a mesh-coupled aircraft for Flight-owned ticks.
     */
    register( craft: any, options: { mode?: FlightCraftMode; actor?: any } = {} ) {
        if ( ! craft ) {
            return;
        }
        this.craft.set( craft, {
            craft,
            mode: options.mode === 'steered' ? 'steered' : 'control',
            actor: options.actor || null,
        } );
    }

    unregister( craft: any ) {
        if ( ! craft ) {
            return;
        }
        this.craft.delete( craft );
    }

    /**
     * Advance registered aircraft: shared systems, movement, structure resolve.
     *
     * @param deltaSeconds Seconds since the previous frame (YUKA / rAF delta).
     */
    step( deltaSeconds: number = 1 / 60 ) {
        if ( this.craft.size === 0 ) {
            return;
        }

        let dt = deltaSeconds;
        if ( ! dt || dt <= 0 ) {
            dt = 1 / 60;
        }
        // Cap so a hitch does not teleport the craft.
        if ( dt > 0.05 ) {
            dt = 0.05;
        }

        // aircraft.move treats values > 1 as milliseconds.
        const moveDelta = dt * 1000;

        for ( const entry of this.craft.values() ) {
            const craft = entry.craft;
            if ( ! craft || craft.respawning ) {
                continue;
            }

            // Client gates flight when paused / not piloting (worldFlightActive === false).
            if ( craft.worldFlightActive === false ) {
                continue;
            }

            // Shared sim systems (scanners, weapons, countermeasures, AI defence).
            if ( entry.actor && typeof entry.actor.animate === 'function' ) {
                entry.actor.animate( dt );
            }

            if ( entry.mode === 'control' ) {
                this.stepControl( craft, moveDelta, dt );
            }
            else {
                // Steered craft: nextPosition proposed by client/YUKA; Flight commits.
                this.resolveMove( craft );
                if ( typeof craft.reconcileSteeringPose === 'function' ) {
                    craft.reconcileSteeringPose();
                }
            }
        }
    }

    /**
     * Dual integrate: client-style prediction (no solids) + Flight authority
     * (move + structure resolve). Soft-correct presentation toward authority.
     */
    stepControl( craft: any, moveDelta: number, deltaSeconds: number ) {
        if ( typeof craft.move !== 'function' ) {
            return;
        }

        const snap = captureFlightSnapshot( craft );

        // Prediction — same move, no structure resolve (responsive local feel).
        restoreFlightSnapshot( craft, snap );
        craft.move( moveDelta );
        if ( typeof craft.commitNextPosition === 'function' ) {
            craft.commitNextPosition();
        }
        const predicted = copyFlightPose( craft );

        // Authority — re-integrate from the same snapshot with solids.
        restoreFlightSnapshot( craft, snap );
        craft.move( moveDelta );
        this.resolveMove( craft );

        const authority = copyFlightPose( craft );
        const present = reconcileFlightPose( predicted, authority, deltaSeconds );
        craft.presentPosition = present.position;
        craft.presentRotation = present.rotation;
    }

    /**
     * Propose via nextPosition; collisions raycast outdoor meshes and commit
     * only when the segment is clear.
     */
    resolveMove( mover: any ) {
        if ( ! mover || ! this.collisions ) {
            if ( mover && typeof mover.commitNextPosition === 'function' ) {
                mover.commitNextPosition();
            }
            return true;
        }

        // No probe yet (client still loading) — allow movement rather than freeze.
        if ( ! this.collisions.hasStructureRaycast() ) {
            if ( typeof mover.commitNextPosition === 'function' ) {
                mover.commitNextPosition();
            }
            return true;
        }

        return this.collisions.resolveMove( mover );
    }

}
