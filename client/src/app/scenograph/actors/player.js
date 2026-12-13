/**
 * @name            Player
 * @description     Provides an interface to the player actor in the game.
 * @memberof        l.scenograph.actors
 * @global
 */

/**
 * Vendor libs and base class.
 */
import * as THREE from "three";

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';
import ActorPlayer from '#/game/src/actors/player';

export default class Player {

    // Whether the player is in their vehicle or not.
    mode;

    ready;

    // Character model.
    person;

    // Vehicle model.
    vehicle;

    constructor( actorInstance ) {

        this.actorInstance = actorInstance;

        this.ready = false;

        this.person = false;

        this.vehicle = false;

        // Chase cam yaw, lags behind the ship so turns stay framed.
        this.chaseYaw = 0;

        // True after the player engages OrbitControls until Recentre.
        this.userOrbitActive = false;

        // Client-only camera visual lock (not the weapons-system target).
        this.visualLockTarget = null;

        this.countermeasureKeyHeld = false;

        this.setMode();
    }

    /**
     * Flight input is frozen while inventory or the sensors modal is open.
     */
    flightInputBlocked() {
        if ( l.ui && l.ui.inventory && l.ui.inventory.blocksInput() ) {
            return true;
        }
        if (
            l.scenograph
            && l.scenograph.overlays
            && l.scenograph.overlays.sensors
            && l.scenograph.overlays.sensors.blocksInput()
        ) {
            return true;
        }
        return false;
    }

    hasVisualLock() {
        return !! this.visualLockTarget;
    }

    setVisualLock( mesh ) {
        if ( ! mesh || ! mesh.parent ) {
            this.clearVisualLock();
            return;
        }
        this.visualLockTarget = mesh;
        if ( l.scenograph.overlays && l.scenograph.overlays.axis_orbit ) {
            l.scenograph.overlays.axis_orbit.syncReleaseButton();
        }
    }

    clearVisualLock() {
        this.visualLockTarget = null;
        if ( l.scenograph.overlays && l.scenograph.overlays.axis_orbit ) {
            l.scenograph.overlays.axis_orbit.syncReleaseButton();
        }
        const marker = document.querySelector( '#game_overlay #hud #hud-visual-lock-marker' );
        if ( marker ) {
            marker.hidden = true;
        }
    }

    /**
     * Drop visual lock only when the mesh leaves the world — keep tracking
     * through scanner FOV loss so the camera can keep framing a manoeuvre.
     */
    validateVisualLock() {
        const mesh = this.visualLockTarget;
        if ( ! mesh ) {
            return;
        }

        if ( ! mesh.parent || ( mesh.userData && mesh.userData.object && mesh.userData.object.respawning ) ) {
            this.clearVisualLock();
        }
    }

    setMode( mode = 'vehicle' ) {
        if ( mode === 'vehicle' ) {
            this.mode = 'vehicle';
            if ( l.ui && l.ui.inventory ) {
                l.ui.inventory.hidePersonButton();
            }
        }
        else {
            this.mode = 'person';
            if ( l.ui && l.ui.inventory ) {
                l.ui.inventory.showPersonButton();
            }
        }
    }

    resetFlight() {
        const object = this.vehicle?.mesh?.userData?.object;
        if ( object ) {
            object.airSpeed = 0;
            object.verticalSpeed = 0;
            object.controls.changing = false;
            object.controls.throttleUp = false;
            object.controls.throttleDown = false;
            object.controls.moveUp = false;
            object.controls.moveDown = false;
            object.controls.moveLeft = false;
            object.controls.moveRight = false;

            if ( this.spawn ) {
                object.position.x = this.spawn.position.x;
                object.position.y = this.spawn.position.y;
                object.position.z = this.spawn.position.z;
                object.rotation.x = this.spawn.rotation.x;
                object.rotation.y = this.spawn.rotation.y;
                object.rotation.z = this.spawn.rotation.z;
            }

            if ( typeof object.clearPresentationPose === 'function' ) {
                object.clearPresentationPose();
            }
            object.worldFlightActive = false;

            this.vehicle.updateMesh();
        }

        if ( this.person && this.person.mesh ) {
            this.person.mesh.visible = false;
        }

        this.chaseYaw = this.vehicle?.mesh?.rotation.y ?? 0;
        this.userOrbitActive = false;
        this.clearVisualLock();
        if ( l.scenograph.overlays && l.scenograph.overlays.axis_orbit ) {
            l.scenograph.overlays.axis_orbit.dragging = false;
            if ( l.scenograph.overlays.axis_orbit.controls ) {
                l.scenograph.overlays.axis_orbit.syncControlsTarget();
                l.scenograph.overlays.axis_orbit.controls.update();
            }
        }
    }

    async load() {

        // Setup aircraft, used for the intro sequence.
        this.vehicle = new l.scenograph.objects.vehicles.valiant();
        await this.vehicle.load();
        this.vehicle.mesh.name = 'Player Ship';
        this.vehicle.mesh.userData.objectClass = 'player';
        this.vehicle.mesh.userData.targetable = false;
        this.vehicle.mesh.userData.actor = new ActorPlayer( this.vehicle.mesh, l.current_scene.scene );
        l.scenograph.game.wireActor( this.vehicle.mesh.userData.actor );
        l.scenograph.entityManager.add( this.vehicle.mesh.userData.actor.entity );
        l.current_scene.scene.add(
          this.vehicle.mesh
        );
        l.current_scene.animation_queue.push(
            delta => this.animate(delta)
        );
        l.current_scene.animation_queue.push(
            delta => this.vehicle.animate(delta)
        );

        // Setup person, used for the hangar scene.
        this.person = new l.scenograph.objects.vehicles.person(this.actorInstance);
        l.current_scene.scene.add(
            this.person.mesh
        );
        l.current_scene.animation_queue.push(
            delta => this.person.animate(delta)
        );

        this.setVehicleVisible( false );

        const object = this.vehicle.mesh.userData.object;
        this.spawn = {
            position: { x: object.position.x, y: object.position.y, z: object.position.z },
            rotation: { x: object.rotation.x, y: object.rotation.y, z: object.rotation.z },
        };

        this.registerFlightWithWorld();

    }

    /**
     * Flight owns move + structure resolve; client only writes controls and presents.
     */
    registerFlightWithWorld() {
        const world = l.current_scene && l.current_scene.world;
        const flight = world && world.flight;
        const craft = this.vehicle && this.vehicle.mesh && this.vehicle.mesh.userData.object;
        const actor = this.vehicle && this.vehicle.mesh && this.vehicle.mesh.userData.actor;
        if ( ! flight || ! craft || typeof flight.register !== 'function' ) {
            return;
        }
        craft.worldFlightActive = false;
        flight.register( craft, { mode: 'control', actor } );
    }

    unregisterFlightWithWorld() {
        const world = l.current_scene && l.current_scene.world;
        const flight = world && world.flight;
        const craft = this.vehicle && this.vehicle.mesh && this.vehicle.mesh.userData.object;
        if ( ! flight || ! craft || typeof flight.unregister !== 'function' ) {
            return;
        }
        flight.unregister( craft );
    }

    setVehicleVisible( visible, targetable = visible ) {
        if ( ! this.vehicle || ! this.vehicle.mesh ) {
            return;
        }
        this.vehicle.mesh.visible = visible;
        this.vehicle.mesh.userData.targetable = targetable;
        if ( this.vehicle.trail && this.vehicle.trail.mesh ) {
            this.vehicle.trail.mesh.visible = false;
        }
    }

    // Internal helper to manage state changes of aircraft controls.
    updateControls() {
        if ( this.flightInputBlocked() ) {
            const object = this.vehicle.mesh.userData.object;
            object.controls.changing = false;
            object.controls.throttleUp = false;
            object.controls.throttleDown = false;
            object.controls.moveUp = false;
            object.controls.moveDown = false;
            object.controls.moveLeft = false;
            object.controls.moveRight = false;
            return;
        }

        let mappings = {
            throttleUp  :  'W',
            throttleDown:  'S',
            moveUp      :  ' ',
            moveDown    :  'shift',
            moveLeft    :  'A',
            moveRight   :  'D',
        }
        let changing = false;
        for ( const [ controlName, keyMapping ] of Object.entries( mappings ) ) {
            if ( l.scenograph.controls.keyboard.pressed( keyMapping ) ) {
                this.vehicle.mesh.userData.object.controls[ controlName ] = true;
                changing = true;
            }
            else {

                this.vehicle.mesh.userData.object.controls[ controlName ] = false;

                if ( l.scenograph.controls.touch ) {
                    // Check if any touchpad controls are being pressed
                    if (
                        l.scenograph.controls.touch.controls.moveUp ||
                        l.scenograph.controls.touch.controls.moveDown ||
                        l.scenograph.controls.touch.controls.moveForward ||
                        l.scenograph.controls.touch.controls.moveBackward ||
                        l.scenograph.controls.touch.controls.moveLeft ||
                        l.scenograph.controls.touch.controls.moveRight
                    ) {
                        changing = true;
                        if ( l.scenograph.controls.touch.controls.moveUp ) {
                            this.vehicle.mesh.userData.object.controls.moveUp = true;
                        }
                        if ( l.scenograph.controls.touch.controls.moveDown ) {
                            this.vehicle.mesh.userData.object.controls.moveDown = true;
                        }
                        if ( l.scenograph.controls.touch.controls.moveForward ) {
                            this.vehicle.mesh.userData.object.controls.throttleUp = true;
                        }
                        if ( l.scenograph.controls.touch.controls.moveBackward ) {
                            this.vehicle.mesh.userData.object.controls.throttleDown = true;
                        }
                        if ( l.scenograph.controls.touch.controls.moveLeft ) {
                            this.vehicle.mesh.userData.object.controls.moveLeft = true;
                        }
                        if ( l.scenograph.controls.touch.controls.moveRight ) {
                            this.vehicle.mesh.userData.object.controls.moveRight = true;
                        }
                    }

                }
            }
        }
        this.vehicle.mesh.userData.object.controls.changing = changing;

        // Edge-triggered decoy deploy (C). Shared game-core countermeasure path.
        const cmPressed = l.scenograph.controls.keyboard.pressed( 'C' );
        if ( cmPressed && ! this.countermeasureKeyHeld ) {
            const actor = this.vehicle.mesh.userData.actor;
            if ( actor && typeof actor.deployCountermeasure === 'function' ) {
                actor.deployCountermeasure();
            }
        }
        this.countermeasureKeyHeld = cmPressed;

    }

    getChaseCameraPosition( yaw = this.chaseYaw, pitch = 0, aroundCentre = false ) {
        return this.vehicle.getChaseCameraPosition( yaw, pitch, aroundCentre );
    }

    aimChaseCamera( aroundCentre = false ) {
        this.vehicle.aimChaseCamera( aroundCentre );
    }

    hasUserOrbitFraming() {
        const axisOrbit = l.scenograph.overlays && l.scenograph.overlays.axis_orbit;
        const dragging = axisOrbit && axisOrbit.dragging;
        return this.userOrbitActive || dragging;
    }

    updateCamera( rY, tY, tZ ) {
        const ship = this.vehicle.mesh;
        const cam = l.scenograph.cameras.player;
        const heading = ship.rotation.y;
        const axisOrbit = l.scenograph.overlays && l.scenograph.overlays.axis_orbit;

        this.validateVisualLock();
        this.vehicle.camera_distance = this.vehicle.chaseCameraDistance();

        if ( this.hasUserOrbitFraming() && axisOrbit ) {
            // OrbitControls owns camera position around the hull pivot.
            // Visual lock does not fight user orbit until Recentre restores chase framing.
            axisOrbit.updatePlayerOrbit();
        }
        else if ( this.visualLockTarget ) {
            this.updateVisualLockCamera( cam, ship );
        }
        else {
            // Lag placement yaw behind the ship so the camera sits outside the turn.
            let yawError = Math.atan2( Math.sin( heading - this.chaseYaw ), Math.cos( heading - this.chaseYaw ) );
            this.chaseYaw += yawError * ( rY != 0 ? 0.12 : 0.22 );

            yawError = Math.atan2( Math.sin( heading - this.chaseYaw ), Math.cos( heading - this.chaseYaw ) );
            const maxLag = 0.45;
            if ( Math.abs( yawError ) > maxLag ) {
                this.chaseYaw = heading - Math.sign( yawError ) * maxLag;
            }

            const pos = this.vehicle.getChaseCameraPosition( this.chaseYaw, 0, false );
            cam.position.set( pos.x, pos.y, pos.z );
            this.vehicle.aimChaseCamera( false, null );
        }

        cam.updateProjectionMatrix();
    }

    /**
     * Visual lock camera: sit opposite the contact so the ship stays between
     * camera and target, dolly back to keep both in frame, look at a blend point.
     */
    updateVisualLockCamera( cam, ship ) {
        const target = this.visualLockTarget;
        const dx = target.position.x - ship.position.x;
        const dz = target.position.z - ship.position.z;
        const separation = Math.sqrt( dx * dx + dz * dz );

        // Camera yaw faces the target so the chase rig sits behind the ship on that axis.
        const desiredYaw = Math.atan2( dx, dz );
        let yawError = Math.atan2(
            Math.sin( desiredYaw - this.chaseYaw ),
            Math.cos( desiredYaw - this.chaseYaw )
        );
        this.chaseYaw += yawError * 0.18;

        // Keep a near-normal chase distance so the player stays a consistent size.
        // Only ease back slightly when the contact is very close.
        const baseDistance = Math.abs( this.vehicle.chaseCameraDistance() );
        let dolly = baseDistance;
        if ( separation < baseDistance * 1.25 ) {
            dolly = Math.min( baseDistance * 1.25, Math.max( baseDistance, separation * 0.55 + 12 ) );
        }
        const distance = -dolly;

        const pos = this.vehicle.getChaseCameraPosition( this.chaseYaw, 0, false, distance );
        // Nudge sideways so the player sits off-centre while lookAt keeps the target centred.
        const sideOffset = 7;
        cam.position.set(
            pos.x + Math.cos( this.chaseYaw ) * sideOffset,
            pos.y,
            pos.z - Math.sin( this.chaseYaw ) * sideOffset
        );
        this.vehicle.aimChaseCamera( false, target );
    }

    /**
     * Animate hook.
     *
     * Pilots this actor's vehicle when it is the active player.
     *
     * @method animate
     * @memberof Player
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate( delta ) {

        if ( ! this.vehicle || ! this.vehicle.mesh.userData.object ) {
            return;
        }

        const ship = this.vehicle.mesh.userData.object;
        const flightReady = l.current_scene.objects.demoTour
            && l.current_scene.objects.demoTour.ready
            && ( l.mode === 'single_player' || l.mode === 'multi_player' )
            && l.scenograph.actors.player === this
            && this.mode === 'vehicle'
            && ! ship.respawning;

        // World skips move/systems while the player is not piloting or controls are off.
        ship.worldFlightActive = !! flightReady
            && !!( l.current_scene.settings && l.current_scene.settings.game_controls );

        if ( ! flightReady ) {
            if ( this.visualLockTarget ) {
                this.clearVisualLock();
            }
            return;
        }

        if ( l.current_scene.settings.game_controls ) {

            this.updateControls();

            if ( l.scenograph.modes.multiplayer.connected ) {
                l.scenograph.modes.multiplayer.socket.emit( 'input', ship.controls );
            }

            // Scanners / weapons / CM advance via actor.update in World.update (Flight).
        }

        // Mesh/camera present after game.animate → World.update — see presentFlight().
    }

    /**
     * Copy Flight presentation pose to the mesh and chase camera.
     * Called from scenograph.animate after l.scenograph.game.animate.
     */
    presentFlight( delta ) {
        if ( ! this.vehicle || ! this.vehicle.mesh.userData.object ) {
            return;
        }
        const ship = this.vehicle.mesh.userData.object;
        if ( ! ship.worldFlightActive ) {
            return;
        }

        this.vehicle.updateMesh( delta );

        // Trail samples mesh world matrix — must run after presentation sync.
        if ( typeof this.vehicle.animateTrail === 'function' ) {
            this.vehicle.animateTrail();
        }

        const turning = ship.controls && ( ship.controls.moveLeft || ship.controls.moveRight );
        this.updateCamera( turning ? 1 : 0, 0, 0 );
    }

}
