/**
 * Base Aircraft class
 *
 * @todo:
 * - Add weight and wind resistance
 */

import { normaliseSpeedDelta, easeOutExpo, easeInQuad, easeInOutExpo } from '../../helpers';
import Inventory from '../../items/inventory';
import { drainIntoCapacitor, totalCharge } from '../../items/langeniumCrystal';
import { emitCombatEvent } from '../../combat/events';
import { combatantDisplayName } from '../../combat/naming';
import { AABB, Vec3 } from '../../types';

export default class BaseAircraft {
    public mesh;
    public score:           { kills: number; deaths: number }   = { kills: 0, deaths: 0 };
    public standing:        number                              = 0;
    public hitPoints:       number                              = 100;
    public respawning:      boolean                             = false;
    public airSpeed:        number                              = 0;
    public verticalSpeed:   number                              = 0;
    public maxForward:      number                              = 3.7 * 5;    // Reading as 200 knots on the airspeed instrument, may not be correct.
    public maxBackward:     number                              = 2.0;
    public maxUp:           number                              = 3.7 * 2.5;
    public maxDown:         number                              = 3.7 * 5;  // gravity?
    public cruiseForward:   number                              = 400 / 60;   // Cap before afterburner (~400 km/h HUD @ 60 FPS).
    public capacitor:       number                              = 1;          // 0..1 charge; afterburner while > 0.
    public capacitorDrainPerSecond:     number                  = 1 / 30;     // Full tank lasts 30s under afterburner.
    // Ambient trickle with no crystals (1/5 of the crystal-fed rate).
    public capacitorRechargePerSecond:  number                  = 1 / 450;
    // Limp cruise (above 40 km/h, no crystals) burns residual CAP at twice the ambient trickle.
    public lowPowerCruiseDrainPerSecond: number                 = 2 / 450;
    // Crystal feed: ~90s to fill an empty capacitor; 1 MWh ≈ one full fill.
    public crystalCapacitorChargePerSecond: number              = 1 / 90;
    public crystalDrainMwhPerSecond:        number              = 1 / 90;
    public lowPowerForward: number                              = 40 / 60;    // Free limp speed (~40 km/h HUD @ 60 FPS).
    public lowPowerCeilingY: number                             = 11;         // 10 m above ocean surface at y = 1.
    public autoAfterburner: boolean                             = true;       // When false, airspeed is capped at cruise.
    public afterburnerThreshold: number                         = 0.25;       // Min charge to initiate afterburner (auto on).
    public inventory:       Inventory                           = new Inventory( 8 );
    // @todo: Introduce max turn speed for the vehicle
    public heading:         number                              = 0;
    public altitude:        number                              = 0;
    public horizon:         [number, number]                    = [0, 0];
    public position:        Vec3 = { x: 0, y: 8.5, z: 0 };
    public nextPosition:    Vec3 = { x: 0, y: 8.5, z: 0 };
    public startPosition:   Vec3 = { x: 0, y: 8.5, z: 0 };
    public rotation:        Vec3 = { x: 0, y: 0, z: 0 };
    // Hull proxy for World structure collision (metres).
    public aabb:            AABB = { halfSize: { x: 6, y: 3, z: 10 } };

    public controls: {
        changing: boolean,
        throttleUp: boolean;
        throttleDown: boolean;
        moveUp: boolean;
        moveDown: boolean;
        moveLeft: boolean;
        moveRight: boolean;
    } = {
        changing: false,
        throttleUp: false,
        throttleDown: false,
        moveUp: false,
        moveDown: false,
        moveLeft: false,
        moveRight: false
    };

    constructor( mesh ) {
        this.mesh = mesh;
    }

    public blowUp( meshPosition ) {
        let seed = Math.round(Math.random() * 10);

        if ( window.location.pathname == 'https://langenium.com' && l.config.settings.fast == false ) {
          for ( var i = 0; i < seed; i++ ) {
              let xOffset = 10 - Math.random() * 20;
              let yOffset = 10 - Math.random() * 20;
              let zOffset = 10 - Math.random() * 20;

              let explosionPosition = meshPosition.clone();
              explosionPosition.x += xOffset;
              explosionPosition.y += yOffset;
              explosionPosition.z += zOffset;

              setTimeout( () => {
                  l.scenograph.objects.projectiles.missile.loadExplosion( explosionPosition );
              }, 250 * Math.random() )

          }
        }
        else {
          setTimeout( () => {
              l.scenograph.objects.projectiles.missile.loadExplosion( meshPosition );
          }, 250 * Math.random() )
        }

    };

    /**
     * Damages the aircraft based on the incoming damage.
     *
     * Returns the calculated final damage amount.
     *
     * @param damagePoints
     * @param originMesh
     * @returns
     */
    public damage( damagePoints, originMesh ): number {
        let targetDestroyed = false;
        let damage = damagePoints;
        let seed = Math.random();

        // Critical Fail
        if ( seed < 0.05 ) {
            damage = 0;
        }

        // Critical Success
        if ( seed > 0.95 ) {
            damage = damage * 2;
        }

        // Apply damage to the aircrafts hitpoints.
        if ( this.respawning ) {
            return [ 0, false ];
        }

        // Let combat AI react to the shooter (e.g. pirate aggro) even on zero-damage rolls.
        const actor = this.mesh && this.mesh.userData && this.mesh.userData.actor;
        if ( actor && typeof actor.onDamaged === 'function' ) {
            actor.onDamaged( originMesh );
        }

        if ( this.hitPoints <= damage ) {
            targetDestroyed = true;
            this.hitPoints = 0;
            this.respawning = true;
            // Add an explosion special effect
            // @todo: v7 Figure out a way to signal this to happen without l. global object access
            this.blowUp( this.mesh.position );

            // Disable targeting until respawn.
            this.mesh.userData.targetable = false;
            this.mesh.visible = false;

            // Remove respective target locks as the target object is 'dead' / being reset.
            originMesh.userData.actor.scanners.untrackTarget( this.mesh.uuid );
            this.mesh.userData.actor.scanners.untrackTarget( originMesh.uuid );

            // Update scores.
            this.score.deaths += 1;
            originMesh.userData.object.score.kills += 1;

            const victimName = combatantDisplayName( this.mesh );
            const killerName = combatantDisplayName( originMesh );
            emitCombatEvent( 'aircraft_destroyed', {
                name: victimName,
                killerName,
            } );

            this.airSpeed = 0;
            this.verticalSpeed = 0;
            this.capacitor = 1;
            this.controls.changing = false;
            this.controls.throttleUp = false;
            this.controls.throttleDown = false;
            this.controls.moveUp = false;
            this.controls.moveDown = false;
            this.controls.moveLeft = false;
            this.controls.moveRight = false;
            if ( this.mesh.userData.actor && this.mesh.userData.actor.countermeasures ) {
                const actor = this.mesh.userData.actor;
                const abandoned = actor.countermeasures.resetCharges();
                if ( abandoned && typeof actor.disposeDecoy === 'function' ) {
                    for ( let i = 0; i < abandoned.length; i++ ) {
                        actor.disposeDecoy( abandoned[ i ] );
                    }
                }
            }

            const active = l.scenograph.actors.player;
            const playerDown = active
                && active.vehicle
                && this.mesh === active.vehicle.mesh
                && active.mode === 'vehicle'
                && l.mode !== 'home'
                && l.mode !== 'hangar';

            // Wait 3 seconds before 'respawn'.
            setTimeout( () => {
                this.hitPoints = 100;
                this.respawning = false;

                if ( playerDown && l.scenograph.hangar && l.mode !== 'home' ) {
                    emitCombatEvent( 'aircraft_respawned', {
                        name: victimName,
                        location: 'hangar',
                    } );
                    l.scenograph.hangar.enterHangar();
                    return;
                }

                this.respawnAtStart();
                emitCombatEvent( 'aircraft_respawned', {
                    name: victimName,
                    location: 'start',
                } );
            }, 3000 );

        }
        else {
            this.hitPoints -= damage;
        }

        return [ damage, targetDestroyed ];
    }

    /**
     * Hangar servicing: restore hull and capacitor while the craft is docked.
     */
    serviceAtHangar(): void {
        this.hitPoints = 100;
        this.respawning = false;
        this.capacitor = 1;
    }

    /**
     * Bring this craft back at its start, on its existing patrol.
     * Player ships and the demo tour stay hidden unless that craft is in play.
     */
    respawnAtStart() {
        const actor = this.mesh.userData.actor;
        if ( actor && typeof actor.clearAggro === 'function' ) {
            actor.clearAggro();
        }
        const entity = actor && actor.entity;
        if ( entity ) {
            entity.position.set( this.startPosition.x, this.startPosition.y, this.startPosition.z );
            if ( entity.velocity ) {
                entity.velocity.set( 0, 0, 0 );
            }
        }

        this.rotation.x = 0;
        this.rotation.y = 0;
        this.rotation.z = 0;
        this.airSpeed = 0;
        this.verticalSpeed = 0;
        this.capacitor = 1;

        const demo = l.current_scene.objects.demoTour;
        let sessionShip = demo && this.mesh === demo.mesh;
        if ( l.scenograph.actors ) {
            for ( const pilot of l.scenograph.actors.getAll() ) {
                if ( pilot.vehicle && pilot.vehicle.mesh === this.mesh ) {
                    sessionShip = true;
                }
            }
        }

        let inWorld = true;
        if ( sessionShip ) {
            const active = l.scenograph.actors.player;
            const demoInWorld = demo && this.mesh === demo.mesh && ( ! l.mode || l.mode === 'home' );
            const playerInWorld = active && active.mode === 'vehicle' && active.vehicle && this.mesh === active.vehicle.mesh;
            inWorld = demoInWorld || playerInWorld;
        }

        this.mesh.userData.targetable = inWorld;
        this.mesh.visible = inWorld;
    }

    /**
     * Change aircraft velocity based on current and what buttons are pushed by the player.
     *
     * @param currentVelocity
     * @param increasePushed
     * @param decreasePushed
     */
    private _changeVelocity(stepIncrease, stepDecrease, currentVelocity, increasePushed, decreasePushed, increaseMax, decreaseMax, dragFactor): number {
        let newVelocity = currentVelocity;

        if (increasePushed) {

            // Check if the change puts us over the max.
            let tempVelocity = newVelocity - stepIncrease;
            if (Math.abs(increaseMax) >= Math.abs(tempVelocity))
                newVelocity = tempVelocity;
        }
        else {
            if (decreasePushed) {

                // Check if the change puts us over the max.
                let tempVelocity = newVelocity + stepDecrease;
                if (Math.abs(decreaseMax) >= tempVelocity)
                    newVelocity = tempVelocity;
            }
            else {
                if (newVelocity != 0) {

                    if (Math.abs(newVelocity) > 0.1) {
                        // Ease out the velocity exponentially to simulate drag
                        newVelocity *= dragFactor;
                    }
                    else {
                        newVelocity = 0;
                    }
                }

            }
        }

        return newVelocity;
    }

    /**
     * Convert move() time_delta to seconds.
     * Client clock uses seconds; server instance uses milliseconds.
     *
     * @param time_delta
     */
    private _deltaSeconds( time_delta: number ): number {
        let seconds: number = 1 / 60;

        if ( time_delta && time_delta > 0 ) {
            seconds = time_delta > 1 ? time_delta / 1000 : time_delta;
            if ( seconds > 0.05 ) {
                seconds = 0.05;
            }
        }

        return seconds;
    }

    /**
     * Ease airspeed down toward a forward speed cap without snapping.
     */
    private _easeTowardForwardCap( forwardCap: number, dtSeconds: number ): void {
        if ( Math.abs( this.airSpeed ) <= forwardCap ) {
            return;
        }

        const sign = this.airSpeed < 0 ? -1 : 1;
        const excess = Math.abs( this.airSpeed ) - forwardCap;
        this.airSpeed = sign * ( forwardCap + excess * Math.pow( 0.92, dtSeconds * 60 ) );
        if ( Math.abs( this.airSpeed ) - forwardCap < 0.01 ) {
            this.airSpeed = sign * forwardCap;
        }
    }

    /**
     * True when no charged crystals remain — limp-home power only.
     * Free flight at lowPowerForward; residual capacitor can unlock cruise.
     */
    public isLowPower(): boolean {
        return totalCharge( this.inventory ) <= 0;
    }

    /**
     * Move the aircraft based on velocity, direction and time delta between frames.
     *
     * @param time_delta
     */
    public move( time_delta: number ): object {
        let stepSize:           number = .05 * normaliseSpeedDelta( time_delta ),
            rY:                 number = 0,
            tZ:                 number = 0,
            tY:                 number = 0,
            radian:             number = (Math.PI / 180),
            dtSeconds:          number = this._deltaSeconds( time_delta ),
            cruiseCap:          number = Math.min( this.maxForward, this.cruiseForward ),
            canAfterburn:       boolean = false,
            effectiveMaxForward: number = cruiseCap,
            lowPower:           boolean = this.isLowPower(),
            crystalTaken:       number = 0,
            speed:              number = 0;

        if ( lowPower ) {
            // No crystal plant: afterburner offline. Residual CAP unlocks cruise only.
            canAfterburn = false;
            effectiveMaxForward = this.capacitor > 0 ? cruiseCap : this.lowPowerForward;
        }
        else {
            // Auto afterburner: initiate only at/above threshold; sustain until empty once above cruise.
            if ( this.autoAfterburner && this.capacitor > 0 ) {
                if ( Math.abs( this.airSpeed ) > this.cruiseForward ) {
                    canAfterburn = true;
                }
                else if ( this.capacitor >= this.afterburnerThreshold ) {
                    canAfterburn = true;
                }
            }
            effectiveMaxForward = canAfterburn ? this.maxForward : cruiseCap;
        }

        // Update Airspeed (horizontal velocity)
        this.airSpeed = this._changeVelocity(
            stepSize * easeInOutExpo( 1 - ( Math.abs ( this.airSpeed ) / effectiveMaxForward ) ),
            stepSize,
            this.airSpeed,
            this.controls.throttleUp,
            this.controls.throttleDown,
            effectiveMaxForward,
            this.maxBackward,
            easeOutExpo( 0.987 )
        );

        speed = Math.abs( this.airSpeed );

        if ( lowPower ) {
            // Afterburner is offline without crystals — ease out of overdrive first.
            if ( speed > cruiseCap ) {
                this._easeTowardForwardCap( cruiseCap, dtSeconds );
                speed = Math.abs( this.airSpeed );
            }

            if ( speed > this.lowPowerForward ) {
                // Burning residual CAP to hold cruise; drain at twice ambient trickle.
                this.capacitor = Math.max(
                    0,
                    this.capacitor - this.lowPowerCruiseDrainPerSecond * dtSeconds
                );
                if ( this.capacitor <= 0 ) {
                    this._easeTowardForwardCap( this.lowPowerForward, dtSeconds );
                }
            }
            else {
                // Free limp speed: ambient trickle only.
                this.capacitor = Math.min(
                    1,
                    this.capacitor + this.capacitorRechargePerSecond * dtSeconds
                );
            }
        }
        else if ( speed > this.cruiseForward ) {
            // Afterburner burn. Cruise with crystals is stable (no CAP drain).
            this.capacitor = Math.max( 0, this.capacitor - this.capacitorDrainPerSecond * dtSeconds );
            if ( this.capacitor <= 0 ) {
                this._easeTowardForwardCap( cruiseCap, dtSeconds );
            }
        }

        // Crystal feed tops up the capacitor whenever it is below full.
        // 1 MWh maps to one full capacitor fill, so remaining headroom is also MWh.
        if ( this.capacitor < 1 ) {
            const mwhBudget = Math.min(
                this.crystalDrainMwhPerSecond * dtSeconds,
                ( 1 - this.capacitor )
                    * this.crystalDrainMwhPerSecond
                    / this.crystalCapacitorChargePerSecond
            );
            crystalTaken = drainIntoCapacitor( this.inventory, mwhBudget );
            if ( crystalTaken > 0 ) {
                this.capacitor = Math.min(
                    1,
                    this.capacitor
                        + crystalTaken
                            * this.crystalCapacitorChargePerSecond
                            / this.crystalDrainMwhPerSecond
                );
            }
        }

        lowPower = this.isLowPower();

        // Update Vertical Speed (velocity)
        this.verticalSpeed = this._changeVelocity(
            stepSize * easeInOutExpo( 1 - ( Math.abs ( this.verticalSpeed ) / this.maxUp ) ),
            stepSize * easeInOutExpo( 1 - ( Math.abs ( this.verticalSpeed ) / this.maxDown ) ),
            this.verticalSpeed,
            this.controls.moveDown,     // Note: Move Down/Up is reversed by design.
            this.controls.moveUp,
            this.maxDown,
            this.maxUp,
            easeInQuad( 0.321 )
        );

         // Check the vertical speed exceeds minimum threshold for change in vertical position
         if (Math.abs(this.verticalSpeed) > 0.01) {
            tY = this.verticalSpeed;
        }

        // Turning
        if (this.controls.moveLeft) {
            rY += radian;
        }
        else {
            if (this.controls.moveRight) {
                rY -= radian;
            }
        }

        // Check if we have significant airspeed
        if (Math.abs(this.airSpeed) > 0.01) {

            // Set change in Z position based on airspeed
            tZ = this.airSpeed;

        }

        // Animate the ship's rotation in the game client based on controls.
        if (
            !(this.controls.throttleDown || this.controls.throttleUp) &&
            !(this.controls.moveDown || this.controls.moveUp)
        ) {
            this.rotation.x *= .9;
        }

        if (rY != 0) {
            if (Math.abs(this.rotation.z) < Math.PI / 4) {
                this.rotation.z += rY / Math.PI;
            }

            this.rotation.y += rY;
        }
        else {
            this.rotation.z *= .9;
        }

        let xDiff = tZ * Math.sin(this.rotation.y),
            zDiff = tZ * Math.cos(this.rotation.y);

        // Low power: refuse climb above the limp ceiling.
        if ( lowPower && this.position.y >= this.lowPowerCeilingY && tY > 0 ) {
            tY = 0;
            this.verticalSpeed = 0;
        }

        // Low power above the limp ceiling: settle at twice max descent, never snap.
        if ( lowPower && this.position.y > this.lowPowerCeilingY ) {
            const forcedDescent = -this.maxDown * 2;

            if ( tY > forcedDescent ) {
                tY = forcedDescent;
                this.verticalSpeed = forcedDescent;
            }

            if ( this.position.y + tY <= this.lowPowerCeilingY ) {
                tY = this.lowPowerCeilingY - this.position.y;
                this.verticalSpeed = 0;
            }
        }

        // Propose the next pose; World commits after structure obstacle checks.
        this.nextPosition = {
            x: this.position.x,
            y: this.position.y,
            z: this.position.z,
        };

        // "1" is the floor limit as it's the ocean surface and the camera clips through the water any lower.
        if ( this.nextPosition.y + tY >= 1 ) {
            this.nextPosition.y += tY;
        } else {
            this.verticalSpeed = 0;
        }

        this.nextPosition.x += xDiff;
        this.nextPosition.z += zDiff;

        return [ rY, tY, tZ ];

    }

    public getAABB() {
        return {
            min: {
                x: this.position.x - this.aabb.halfSize.x,
                y: this.position.y - this.aabb.halfSize.y,
                z: this.position.z - this.aabb.halfSize.z,
            },
            max: {
                x: this.position.x + this.aabb.halfSize.x,
                y: this.position.y + this.aabb.halfSize.y,
                z: this.position.z + this.aabb.halfSize.z,
            },
        };
    }

    public getAABBNext() {
        return {
            min: {
                x: this.nextPosition.x - this.aabb.halfSize.x,
                y: this.nextPosition.y - this.aabb.halfSize.y,
                z: this.nextPosition.z - this.aabb.halfSize.z,
            },
            max: {
                x: this.nextPosition.x + this.aabb.halfSize.x,
                y: this.nextPosition.y + this.aabb.halfSize.y,
                z: this.nextPosition.z + this.aabb.halfSize.z,
            },
        };
    }

    public commitNextPosition() {
        this.position = {
            x: this.nextPosition.x,
            y: this.nextPosition.y,
            z: this.nextPosition.z,
        };
    }

}
