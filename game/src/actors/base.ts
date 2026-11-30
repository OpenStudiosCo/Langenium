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
import Countermeasures from '../systems/countermeasures.ts';
import { missilesTargeting } from '../combat/threats.ts';

export default class BaseActor {

    entity;
    mesh;
    type;
    scanners;
    weapons;
    countermeasures;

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

    sync( entity, renderComponent ) {

        // "5" is the bot floor limit as they are a little unpredictable with elastic motion
        if (entity.position.y < 5 ) {
            entity.position.y = 5;
        }

        renderComponent.matrix.copy( entity.worldMatrix );
        renderComponent.position.copy( entity.position );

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
     * Expire decoys owned by this aircraft.
     */
    updateCountermeasures( delta: number = 1 / 60 ) {
        if ( ! this.countermeasures ) {
            return;
        }
        const now = ( typeof l !== 'undefined' && l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : performance.now();
        const active = ( typeof l !== 'undefined' && l.scenograph )
            ? ( l.scenograph.objects.projectiles.missile.active || [] )
            : [];

        // Pull any newly in-range hostiles onto living decoys (not only at deploy time).
        for ( let i = 0; i < this.countermeasures.decoys.length; i++ ) {
            this.countermeasures.divertNearbyMissiles(
                this.countermeasures.decoys[ i ],
                active,
                now
            );
        }

        const expired = this.countermeasures.update( now, delta );
        for ( let i = 0; i < expired.length; i++ ) {
            const decoy = expired[ i ];
            if ( decoy.mesh && typeof l !== 'undefined' && l.scenograph && l.scenograph.objects.projectiles.decoy ) {
                l.scenograph.objects.projectiles.decoy.disposeDecoy( decoy );
            }
        }
    }

    /**
     * Incoming missiles currently seeking this mesh.
     */
    getIncomingMissiles() {
        if ( typeof l === 'undefined' || ! l.scenograph || ! l.scenograph.objects ) {
            return [];
        }
        const active = l.scenograph.objects.projectiles.missile.active || [];
        return missilesTargeting( this.mesh, active );
    }

    /**
     * Attempt to deploy a decoy. Shared by player input and AI.
     *
     * @returns DeployResult `{ decoy, diverted }` or null.
     */
    deployCountermeasure() {
        if ( ! this.countermeasures ) {
            return null;
        }
        const now = ( typeof l !== 'undefined' && l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : performance.now();
        const active = ( typeof l !== 'undefined' && l.scenograph )
            ? ( l.scenograph.objects.projectiles.missile.active || [] )
            : [];
        const result = this.countermeasures.deploy( now, active );
        if ( result && result.decoy && typeof l !== 'undefined' && l.scenograph && l.scenograph.objects.projectiles.decoy ) {
            l.scenograph.objects.projectiles.decoy.present( result.decoy );
            // Late-bind destMesh + catch any missiles that entered range during present().
            const extra = this.countermeasures.divertNearbyMissiles( result.decoy, active, now );
            result.diverted += extra;
        }
        return result;
    }

}
