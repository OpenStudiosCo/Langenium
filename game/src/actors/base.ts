/**
 * Actor Base
 * 
 * Provides an instance of an actor that can be attached to game objects.
 * 
 * Behaviours such as bot AI, path finding and combat are attached to the entity of actors.
 */

import * as YUKA from 'yuka';

import Scanners from '../systems/scanners.ts';
import Weapons from '../systems/weapons.ts';
import Countermeasures from '../systems/weapons/countermeasures.ts';
import { missilesTargeting } from '../combat/threats.ts';

/**
 * Client / test-injected combat I/O so production actors need not read `l`.
 */
export type CombatPorts = {
    now?: () => number;
    activeMissiles?: () => any[];
    launchMissile?: (
        originMesh: any,
        originCoords: any,
        destMesh: any,
        destCoords: any
    ) => void;
    presentDecoy?: ( decoy: any ) => void;
    disposeDecoy?: ( decoy: any ) => void;
    forceAiCountermeasures?: () => boolean;
};

export default class BaseActor {

    entity;
    mesh;
    type;
    scanners;
    weapons;
    countermeasures;
    combatPorts: CombatPorts;

    constructor( mesh, scene, type = 'vehicle' ) {
        /**
         * The Actor's Mesh/3D Object
         * @type {THREE.Object3D}
         * @public
         */
        this.mesh = mesh;
        
        /**
         * The Actor Type, sets entity.
         * @type {string}
         * @public
         */
        this.type = type;

        this.combatPorts = {};

        if ( this.type == 'vehicle' ) {
            /**
             * Use the YUKA vehicle entity.
             * @type {YUKA.Entity}
             * @public
             */
            this.entity = new YUKA.Vehicle();
            this.entity.forward = new YUKA.Vector3( 0, 0, -1 );

            this.scanners = new Scanners( this.entity, this.mesh, scene );
            this.weapons = new Weapons( this.mesh, this.scanners );
            this.countermeasures = new Countermeasures( this.mesh );
        }
    }

    /**
     * Wire clock / missile registry / decoy presentation without reading `l`.
     */
    setCombatPorts( ports: CombatPorts = {} ) {
        this.combatPorts = ports || {};
        if ( this.weapons && typeof this.weapons.setCombatPorts === 'function' ) {
            this.weapons.setCombatPorts( this.combatPorts );
        }
    }

    sync( entity, renderComponent ) {

        // "5" is the bot floor limit as they are a little unpredictable with elastic motion
        if (entity.position.y < 5 ) {
            entity.position.y = 5;
        }

        // Propose pose for Flight structure resolve; do not authoritatively
        // commit mesh position here — Flight.resolveMove owns that.
        const object = renderComponent.userData && renderComponent.userData.object;
        if ( object && object.nextPosition ) {
            object.nextPosition.x = entity.position.x;
            object.nextPosition.y = entity.position.y;
            object.nextPosition.z = entity.position.z;
        }

        renderComponent.matrix.copy( entity.worldMatrix );
        if ( object && object.position ) {
            renderComponent.position.set(
                object.position.x,
                object.position.y,
                object.position.z
            );
        }
        else {
            renderComponent.position.copy( entity.position );
        }

    }

    /**
     * Animate hook.
     * 
     * This method is called within the main game loop.
     * 
     * The game client and server call this function to update game systems.
     * 
     * @method animate
     * @memberof BaseActor
     * @global
    **/
    animate( delta ) {
        this.scanners.animate( delta );
        this.weapons.animate( delta );
        this.updateCountermeasures( delta );
    }

    /**
     * Scene clock via combatPorts; optional override for tests.
     */
    getCombatNow( now?: number ): number {
        if ( typeof now === 'number' ) {
            return now;
        }
        if ( this.combatPorts && typeof this.combatPorts.now === 'function' ) {
            return this.combatPorts.now();
        }
        return ( typeof performance !== 'undefined' ) ? performance.now() : Date.now();
    }

    /**
     * Live missile registry via combatPorts; optional override for tests.
     */
    getActiveMissiles( activeMissiles?: any[] ): any[] {
        if ( Array.isArray( activeMissiles ) ) {
            return activeMissiles;
        }
        if ( this.combatPorts && typeof this.combatPorts.activeMissiles === 'function' ) {
            return this.combatPorts.activeMissiles() || [];
        }
        return [];
    }

    /**
     * Client presentation hooks — no-ops unless combatPorts are wired.
     */
    presentDecoy( decoy ) {
        if ( this.combatPorts && typeof this.combatPorts.presentDecoy === 'function' ) {
            this.combatPorts.presentDecoy( decoy );
        }
    }

    disposeDecoy( decoy ) {
        if ( decoy && this.combatPorts && typeof this.combatPorts.disposeDecoy === 'function' ) {
            this.combatPorts.disposeDecoy( decoy );
        }
    }

    /**
     * Expire decoys owned by this aircraft.
     *
     * @param delta Seconds since last frame.
     * @param now Optional clock override.
     * @param activeMissiles Optional missile list override.
     */
    updateCountermeasures( delta: number = 1 / 60, now?: number, activeMissiles?: any[] ) {
        if ( ! this.countermeasures ) {
            return;
        }
        const clock = this.getCombatNow( now );
        const active = this.getActiveMissiles( activeMissiles );

        // Pull any newly in-range hostiles onto living decoys (not only at deploy time).
        for ( let i = 0; i < this.countermeasures.decoys.length; i++ ) {
            this.countermeasures.divertNearbyMissiles(
                this.countermeasures.decoys[ i ],
                active,
                clock
            );
        }

        const expired = this.countermeasures.update( clock, delta );
        for ( let i = 0; i < expired.length; i++ ) {
            this.disposeDecoy( expired[ i ] );
        }
    }

    /**
     * Incoming missiles currently seeking this mesh.
     */
    getIncomingMissiles( activeMissiles?: any[] ) {
        return missilesTargeting( this.mesh, this.getActiveMissiles( activeMissiles ) );
    }

    /**
     * Attempt to deploy a decoy. Shared by player input and AI.
     *
     * @returns DeployResult `{ decoy, diverted }` or null.
     */
    deployCountermeasure( now?: number, activeMissiles?: any[] ) {
        if ( ! this.countermeasures ) {
            return null;
        }
        const clock = this.getCombatNow( now );
        const active = this.getActiveMissiles( activeMissiles );
        const result = this.countermeasures.deploy( clock, active );
        if ( result && result.decoy ) {
            this.presentDecoy( result.decoy );
            // Catch any missiles that entered range during present().
            const extra = this.countermeasures.divertNearbyMissiles( result.decoy, active, clock );
            result.diverted += extra;
        }
        return result;
    }

}
