/**
 * Weapons Systems
 *
 * Actor-attached fire interface. Countermeasures and the World-owned Missiles
 * registry live under systems/weapons/.
 */

import BaseSystem from './base';

export { default as Countermeasures } from './weapons/countermeasures';
export { default as Missiles } from './weapons/missiles';

export default class Weapons extends BaseSystem {

    // Origin mesh that fired the missile.
    mesh;

    // Scanner systems that determine where we're firing.
    scanners;

    /**
     * Combat I/O from the owning actor (clock + launchMissile).
     */
    combatPorts;

    constructor( mesh, scanners, type = 'missile' ) {
        super();

        this.mesh = mesh;
        this.scanners = scanners;
        this.combatPorts = {};

        if ( type == 'missile' ) {
            this.timeout = 1000; // in milliseconds
        }
    }

    setCombatPorts( ports = {} ) {
        this.combatPorts = ports || {};
    }

    getCombatNow() {
        if ( this.combatPorts && typeof this.combatPorts.now === 'function' ) {
            return this.combatPorts.now();
        }
        return ( typeof performance !== 'undefined' ) ? performance.now() : Date.now();
    }

    // Check if we are ready to fire again.
    ready() {
        return parseInt( this.getCombatNow() ) >= parseInt( this.last ) + parseInt( this.timeout );
    }

    animate( delta ) {
        if ( ! this.ready() ) {
            return;
        }

        // Check scanners for objects to shoot at.
        this.scanners.targets.forEach( ( target ) => {
            if (
                // Check if the object is target locked and not friendly.
                target.mesh.name != 'Missile'
                // @todo: Fix bot AI so it can target lock better.
                && target.locked
                && this.ready()
            ) {
                let negativeStanding = false;

                // Check if the object has an object class game object and do a standing check.
                if (
                    target.mesh.userData.hasOwnProperty( 'object' )
                    && target.mesh.userData.object.hasOwnProperty( 'standing' )
                    && target.mesh.userData.object.standing != this.mesh.userData.object.standing
                ) {
                    negativeStanding = true;
                }

                if ( negativeStanding ) {
                    this.last = this.getCombatNow();

                    if ( this.combatPorts && typeof this.combatPorts.launchMissile === 'function' ) {
                        this.combatPorts.launchMissile(
                            this.mesh,
                            this.mesh.position,
                            target.mesh,
                            target.mesh.position
                        );
                    }
                }
            }
        } );
    }

}
