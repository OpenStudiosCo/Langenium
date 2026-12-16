/***
 * @name            Scanners
 * @description     HUD presentation for the shared game scanners subsystem
 *                  (screen-space symbols / reticules; does not mutate world state).
 * @namespace       l.scenograph.overlays.hud.scanners
 * @memberof        l.scenograph.overlays.hud
 * @global
 */

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';
import {
    altitudeDirection,
    distanceToPlayer,
    formatCombatDistance,
    getPlayerMesh,
    getWaterSurfaceY,
} from '@/helpers/combat.js';

/**
 * Vendor libs and base class.
 */
import * as THREE from "three";

export default class Scanners {
    container;

    trackedObjects;

    constructor( hud ) {
        this.hud = hud;
        this.offset = 10;
        this.container = hud.container.querySelector( '#hud-scanner-targets' );

        this.item_template = document.getElementById( 'hud_scanner_target' ).innerHTML;

        this.trackedObjects = {};
        this.frustum = new THREE.Frustum();
        this._frustumMatrix = new THREE.Matrix4();

        // Per-frame distance / altitude readings keyed by mesh uuid, written
        // in animate and read by slower UI updaters (see recordReading).
        this.readings = {};
        this.frame = 0;

        // Visual lock reticle and its distance / above-below readout.
        this.visualLockMarker = hud.container.querySelector( '#hud-visual-lock-marker' );
        this.visualLockDistance = this.visualLockMarker
            ? this.visualLockMarker.querySelector( '.distance' )
            : null;
        this.visualLockDistanceText = '';
        this.visualLockAltitude = '';
    }

    /**
     * Get the marker symbol.
     *
     * @param {*} symbol
     * @returns custom HTMLElement
     */
    getSymbolElement( symbol ) {
        if ( ! l.scenograph.overlays.map.icons[ symbol ] ) {
            symbol = 'aircraft';
        }
        let element = document.createElement('div');
        element.innerHTML = this.item_template;
        element.querySelector('.symbol').innerHTML = l.scenograph.overlays.map.icons[ symbol ];
        element.firstChild.classList.add( symbol );
        const shape = element.querySelector('.symbol path, .symbol rect');

        if ( shape ) {
            shape.removeAttribute('style');
        }

        return element.firstChild;
    }

    /**
     * Obtains the 2D screen co-ordinate for a 3D object target.
     *
     * @param {*} THREE.Object3D currently in the scene
     * @returns [x,y] screen space coordinates
     * @global
     * @note All references within this method should be globally accessible.
     */
    getWaterSurfaceY() {
        return getWaterSurfaceY();
    }

    /**
     * World point used for HUD projection. Ocean wells are marked at the
     * water surface rather than their submerged shaft origin.
     */
    getOverlayWorldPoint( object, out ) {
        if (
            object
            && object.userData
            && object.userData.objectClass === 'extractors'
        ) {
            out.set(
                object.position.x,
                this.getWaterSurfaceY(),
                object.position.z
            );
            return out;
        }

        object.getWorldPosition( out );
        return out;
    }

    /**
     * Camera frustum for this animation frame (shared with missile incoming markers).
     */
    getFrameFrustum() {
        return this.frustum;
    }

    getScreenCoordinates ( object, frustum ) {
        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        if ( ! scanners ) {
            return [ 0, 0 ];
        }

        const vector = new THREE.Vector3();
        scanners.getOverlayWorldPoint( object, vector );
        const inView = frustum.containsPoint( vector );
        vector.project(l.scenograph.cameras.active);

        let x = (vector.x * 0.5 + 0.5) * l.scenograph.width;
        let y = (1 - (vector.y * 0.5 + 0.5)) * l.scenograph.height;

        if ( x < scanners.offset ) {
            x = scanners.offset;
        }

        if ( y < scanners.offset ) {
            y = scanners.offset;
        }

        if ( x > l.scenograph.width - scanners.offset ) {
            x = l.scenograph.width - scanners.offset;
        }

        if ( y > l.scenograph.height - scanners.offset ) {
            y = l.scenograph.height - scanners.offset;
        }

        if ( ! inView ) {

            let diffX = (l.scenograph.width / 2) - x ;
            let diffZ = (l.scenograph.height / 2) - y ;

            if (Math.abs(diffX) > Math.abs(diffZ)) {
                if ( diffX < 0 ) {
                    x = l.scenograph.width - scanners.offset;
                }
                else {
                    x = scanners.offset;
                }
            }
            else {
                if ( diffZ < 0 ) {
                    y = l.scenograph.height - scanners.offset;
                }
                else {
                    y = scanners.offset;
                }
            }

        }

        return [ x, y ];
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * @method animate
     * @memberof Scanners
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate( delta ) {
        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        if ( ! scanners ) {
            return;
        }

        scanners._frustumMatrix.multiplyMatrices(
            l.scenograph.cameras.active.projectionMatrix,
            l.scenograph.cameras.active.matrixWorldInverse
        );
        scanners.frustum.setFromProjectionMatrix( scanners._frustumMatrix );
        l.scenograph.cameras.active.updateProjectionMatrix();

        const frustum = scanners.frustum;
        scanners.frame++;

        // Use the players scanners to update the overlays.
        l.scenograph.actors.player.vehicle.mesh.userData.actor.scanners.targets.forEach( target => scanners.animateTarget( delta, target, frustum ) );

        scanners.removeOldTargets();

        scanners.toggleRespawningTargets();

        scanners.syncVisualLockMarker( frustum );

        scanners.pruneReadings();

    }

    /**
     * Measure a contact once per frame so every consumer shares the value.
     * Readings are plain data; the UI update loop looks them up by uuid
     * rather than measuring again at its slower rate.
     *
     * @param {THREE.Object3D} mesh
     * @returns {{ distance: number|null, altitude: string, frame: number }}
     */
    recordReading( mesh ) {
        const playerMesh = getPlayerMesh();
        let reading = this.readings[ mesh.uuid ];
        if ( ! reading ) {
            reading = { distance: null, altitude: '', frame: -1 };
            this.readings[ mesh.uuid ] = reading;
        }

        reading.distance = distanceToPlayer( mesh, playerMesh );
        reading.altitude = altitudeDirection( mesh, playerMesh );
        reading.frame = this.frame;
        return reading;
    }

    /**
     * Drop readings for contacts that were not measured this frame.
     */
    pruneReadings() {
        for ( const uuid in this.readings ) {
            if ( this.readings[ uuid ].frame !== this.frame ) {
                delete this.readings[ uuid ];
            }
        }
    }

    /**
     * Screen-space reticle for camera visual lock (distinct from weapons-target brackets).
     */
    syncVisualLockMarker( frustum ) {
        const marker = this.visualLockMarker;
        if ( ! marker ) {
            return;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        const mesh = player && player.visualLockTarget;
        const sensorsOpen = l.scenograph.overlays
            && l.scenograph.overlays.sensors
            && l.scenograph.overlays.sensors.open;

        if ( ! mesh || sensorsOpen ) {
            marker.hidden = true;
            return;
        }

        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        if ( ! scanners ) {
            marker.hidden = true;
            return;
        }

        const [ x, y ] = scanners.getScreenCoordinates( mesh, frustum );
        marker.hidden = false;
        marker.style.left = `${x}px`;
        marker.style.top = `${y}px`;

        scanners.syncVisualLockReadout( mesh );
    }

    /**
     * Distance to the visually locked target, with a chevron when it is
     * clearly above or below the player (same threshold as the minimap hint).
     * DOM is only written when the value changes.
     */
    syncVisualLockReadout( mesh ) {
        if ( ! this.visualLockDistance ) {
            return;
        }

        // Already measured this frame if the target is on the player's scanners.
        let reading = this.readings[ mesh.uuid ];
        if ( ! reading || reading.frame !== this.frame ) {
            reading = this.recordReading( mesh );
        }
        if ( reading.distance === null ) {
            return;
        }

        const distanceText = formatCombatDistance( reading.distance );
        if ( distanceText !== this.visualLockDistanceText ) {
            this.visualLockDistanceText = distanceText;
            this.visualLockDistance.textContent = distanceText;
        }

        const altitude = reading.altitude;
        if ( altitude !== this.visualLockAltitude ) {
            this.visualLockAltitude = altitude;
            this.visualLockMarker.classList.toggle( 'above', altitude === 'above' );
            this.visualLockMarker.classList.toggle( 'below', altitude === 'below' );
        }
    }

    /**
     * Animate the target in the UI overlay
     *
     * @param {*} delta
     * @param {*} trackedObject
     * @param {*} frustum
     */
    animateTarget( delta, target, frustum ) {
        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        if ( ! scanners ) {
            return;
        }

        let [ x, y ] = scanners.getScreenCoordinates( target.mesh, frustum );
        let domElement = scanners.getTargetDomElement( target );
        scanners.recordReading( target.mesh );

        if ( target.scanTime > 0 ) {
            if ( target.scanTime >= 3 ) {
                domElement.classList.add('locked');
                domElement.classList.remove('locking');
            }
            else {
                if ( target.scanTime >= 1 ) {
                    domElement.classList.add('locking');
                    domElement.classList.remove('locked');
                }
                else {
                    domElement.classList.add('tracking');
                    domElement.classList.remove('locked');
                    domElement.classList.remove('locking');
                }
            }

        }
        else {
            domElement.classList.remove('tracking');
            domElement.classList.remove('locked');
            domElement.classList.remove('locking');
        }

        domElement.style.display = `block`;
        domElement.style.left = `${x-10}px`;
        domElement.style.top = `${y-10}px`;
    }


    /**
     * Show/hide markers of objects that are respawning.
     */
    toggleRespawningTargets() {
        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        if ( ! scanners ) {
            return;
        }

        const overlayKeys = Object.keys(scanners.trackedObjects);
        const scannerKeys = l.scenograph.actors.player.vehicle.mesh.userData.actor.scanners.targets.map(t => t.mesh.uuid);

        // Hide targets missing from player scanners, theoretically those are ones being relocated by the engine / respawning.
        const respawningTargets = overlayKeys.filter(k => !scannerKeys.includes(k));
        respawningTargets.map( uuid => {
            scanners.trackedObjects[ uuid ].style.display = 'none';
        } );

    }

    /**
     * Remove markers for objects no longer in the scene.
     */
    removeOldTargets() {
        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        if ( ! scanners ) {
            return;
        }

        for ( const uuid in scanners.trackedObjects ) {
            const sceneObject = l.current_scene.scene.children.filter( mesh => mesh.uuid == uuid );
            if ( sceneObject.length == 0 ) {
                // Remove the marker from the overlay.
                scanners.container.removeChild( scanners.trackedObjects[uuid] );

                // Delete the marker domElement from memory.
                delete scanners.trackedObjects[ uuid ];
            }
        }

    }

    /**
     * Grabs or creates a Dom Element for each target.
     */
    getTargetDomElement( target ) {
        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        if ( ! scanners ) {
            return null;
        }

        let trackedObject = scanners.trackedObjects[ target.mesh.uuid ];

        if ( ! trackedObject ) {

            // Object icon look up table.
            const objectIcons = {
                'bot': 'aircraft',
                'cargoShip': 'ship',
                'city': 'structure',
                'extractors': 'structure',
                'hangar': 'structure',
                'missiles': 'aircraft',
                'player': 'aircraft',
                'refinery': 'structure',
            }

            let symbol = objectIcons[ target.mesh.userData.objectClass ] || 'aircraft';

            scanners.trackedObjects[ target.mesh.uuid ] = scanners.getSymbolElement( symbol );
            trackedObject = scanners.trackedObjects[ target.mesh.uuid ];
            scanners.container.appendChild( trackedObject );
        }

        return trackedObject;

    }

}
