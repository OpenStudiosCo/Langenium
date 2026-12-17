/***
 * @name            SensorsScene
 * @description     Sensors 3D scene, camera, renderer and orbit controls
 * @namespace       l.scenograph.overlays.sensors.scene
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import { getPlayerMesh } from '@/helpers/combat.js';
import {
    OPEN_TRANSITION_MS,
    WORLD_SCALE,
} from '@/scenograph/overlays/sensors/constants.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export default class SensorsScene {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
        this._size = new THREE.Vector2();

        this.root = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera( 50, 1, 0.1, 4000 );
        this.camera.up.set( 0, 1, 0 );
        this.camera.position.set( 0, 42, 72 );
        this.camera.lookAt( 0, 0, 0 );

        this.blipRoot = new THREE.Group();
        this.root.add( this.blipRoot );

        this.canvas = document.createElement( 'canvas' );
        if ( sensors.canvasHost ) {
            sensors.canvasHost.appendChild( this.canvas );
        }

        this.renderer = new THREE.WebGLRenderer( {
            canvas: this.canvas,
            alpha: true,
            antialias: true,
        } );
        this.renderer.setClearColor( 0x000000, 0 );
        this.renderer.setClearAlpha( 0 );
        this.renderer.autoClear = true;

        this.controls = new OrbitControls( this.camera, this.canvas );
        this.controls.enablePan = false;
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.08;
        this.controls.zoomSpeed = 2;
        this.controls.minDistance = 28;
        // Zoom out far enough to read the full disc and contacts just beyond the ring.
        this.controls.maxDistance = 320;
        this.controls.maxPolarAngle = Math.PI * 0.48;
        this.controls.target.set( 0, 0, 0 );
        // Open fully zoomed in, keeping the initial viewing angle.
        this.camera.position.setLength( this.controls.minDistance );
        this.controls.enabled = false;

        // Resting chart pose every open settles into.
        this._homePosition = this.camera.position.clone();
        this._homeQuaternion = this.camera.quaternion.clone();
        this._homeFov = this.camera.fov;

        // Open / close transition between the flight camera and the chart pose.
        this._transition = null;
        this._opacity = 1;
        this._fixedPosition = new THREE.Vector3();
        this._fixedQuaternion = new THREE.Quaternion();
        this._fixedFov = this._homeFov;
        this._flightPosition = new THREE.Vector3();
        this._flightQuaternion = new THREE.Quaternion();
        this._flightFov = this._homeFov;
        this._playerWorld = new THREE.Vector3();
    }


    setControlsEnabled( enabled ) {
        if ( this.controls ) {
            // Orbit input waits for the camera to settle.
            this.controls.enabled = !! enabled && ! this._transition;
        }
    }

    isTransitioning() {
        return !! this._transition;
    }

    isClosing() {
        return !! this._transition && this._transition.closing;
    }

    /**
     * Flight camera pose in chart space: its offset from the player scaled
     * around the player's blip, with the same orientation and field of view.
     * Read every frame so the end tracking the flight view stays on it.
     */
    readFlightPose() {
        const flight = l.scenograph.cameras && l.scenograph.cameras.player;
        const playerMesh = getPlayerMesh();
        const playerBlip = this.sensors.chart.playerBlip;
        if ( ! flight || ! playerMesh || ! playerBlip ) {
            return false;
        }

        playerMesh.getWorldPosition( this._playerWorld );
        this._flightPosition
            .subVectors( flight.position, this._playerWorld )
            .multiplyScalar( WORLD_SCALE )
            .add( playerBlip.position );
        this._flightQuaternion.copy( flight.quaternion );
        this._flightFov = flight.fov || this._homeFov;
        return true;
    }

    /**
     * Opening pulls the chart camera out from the flight pose to its resting
     * pose while the sensors container fades in over the flight view; closing
     * runs the same path backwards from wherever the camera is.
     * Returns false (nothing started) when there is no flight view to blend with.
     */
    beginTransition( closing ) {
        if ( ! this.sensors.container || ! this.readFlightPose() ) {
            return false;
        }

        if ( closing ) {
            this._fixedPosition.copy( this.camera.position );
            this._fixedQuaternion.copy( this.camera.quaternion );
            this._fixedFov = this.camera.fov;
        }
        else {
            this._fixedPosition.copy( this._homePosition );
            this._fixedQuaternion.copy( this._homeQuaternion );
            this._fixedFov = this._homeFov;
        }

        this._transition = {
            closing: !! closing,
            start: performance.now(),
            fromOpacity: closing ? this._opacity : 0,
            toOpacity: closing ? 0 : 1,
        };
        this.setControlsEnabled( false );
        this.applyTransition( 0 );
        return true;
    }

    /**
     * Pose the camera and container for transition progress t (0 → 1).
     */
    applyTransition( t ) {
        const transition = this._transition;
        const eased = THREE.MathUtils.smoothstep( t, 0, 1 );
        this.readFlightPose();

        // Open: flight → fixed pose. Close: fixed pose → flight.
        const closing = transition.closing;
        const fromPosition = closing ? this._fixedPosition : this._flightPosition;
        const toPosition = closing ? this._flightPosition : this._fixedPosition;
        const fromQuaternion = closing ? this._fixedQuaternion : this._flightQuaternion;
        const toQuaternion = closing ? this._flightQuaternion : this._fixedQuaternion;
        const fromFov = closing ? this._fixedFov : this._flightFov;
        const toFov = closing ? this._flightFov : this._fixedFov;

        this.camera.position.lerpVectors( fromPosition, toPosition, eased );
        this.camera.quaternion.slerpQuaternions( fromQuaternion, toQuaternion, eased );
        this.camera.fov = THREE.MathUtils.lerp( fromFov, toFov, eased );
        this.camera.updateProjectionMatrix();

        this._opacity = THREE.MathUtils.lerp( transition.fromOpacity, transition.toOpacity, eased );
        this.sensors.container.style.opacity = String( this._opacity );
    }

    /**
     * Drop any running transition and clear its container fade.
     */
    cancelTransition() {
        this._transition = null;
        this._opacity = 1;
        if ( this.sensors.container ) {
            this.sensors.container.style.opacity = '';
        }
    }

    /**
     * Put the camera back on its resting chart pose.
     */
    resetCamera() {
        this.camera.position.copy( this._homePosition );
        this.camera.quaternion.copy( this._homeQuaternion );
        this.camera.fov = this._homeFov;
        this.camera.updateProjectionMatrix();
    }

    /**
     * Advance the transition; returns true while it still owns the camera.
     */
    updateTransition() {
        if ( ! this._transition ) {
            return false;
        }

        const t = ( performance.now() - this._transition.start ) / OPEN_TRANSITION_MS;
        if ( t < 1 ) {
            this.applyTransition( t );
            return true;
        }

        const closing = this._transition.closing;
        this.cancelTransition();
        if ( closing ) {
            this.sensors.finishClose();
            return false;
        }

        // Settle exactly on the resting pose and hand the camera to orbit controls.
        this.resetCamera();
        this.setControlsEnabled( this.sensors.open );
        return false;
    }


    syncSize() {
        if ( ! this.sensors.canvasHost || ! this.renderer ) {
            return;
        }

        const width = Math.max( 1, this.sensors.canvasHost.clientWidth || window.innerWidth );
        const height = Math.max( 1, this.sensors.canvasHost.clientHeight || window.innerHeight );
        const pixelRatio = Math.min( window.devicePixelRatio || 1, 2 );

        this.renderer.setPixelRatio( pixelRatio );
        this.renderer.getSize( this._size );
        if ( this._size.x !== width || this._size.y !== height ) {
            this.renderer.setSize( width, height, false );
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
        }
    }


    updateControls() {
        // The transition owns the camera; orbit controls would snap it back to the target.
        if ( this.updateTransition() ) {
            return;
        }

        if ( this.controls ) {
            this.controls.update();
        }
    }


    render() {
        if ( ! this.renderer ) {
            return;
        }

        this.renderer.render( this.root, this.camera );
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * Canvas size and orbit damping — before the chart, blips and markers
     * that depend on the camera.
     *
     * @method animate
     * @memberof SensorsScene
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.scene.syncSize();
        sensors.scene.updateControls();
    }


    /**
     * Dispose the geometry, materials and material maps of a subtree whose
     * resources were created by its owner (never shared with world meshes).
     */
    disposeOwned( root ) {
        if ( ! root ) {
            return;
        }

        root.traverse( ( child ) => {
            if ( child.geometry ) {
                child.geometry.dispose();
            }
            if ( ! child.material ) {
                return;
            }
            const materials = Array.isArray( child.material ) ? child.material : [ child.material ];
            for ( let i = 0; i < materials.length; i++ ) {
                if ( materials[ i ].map ) {
                    materials[ i ].map.dispose();
                }
                materials[ i ].dispose();
            }
        } );
    }


    dispose() {
        if ( this.controls ) {
            this.controls.dispose();
            this.controls = null;
        }

        if ( this.renderer ) {
            this.renderer.dispose();
            // dispose() alone leaves the WebGL context alive until GC; browsers cap
            // live contexts and will force-lose the game and logo contexts instead.
            this.renderer.forceContextLoss();
            this.renderer = null;
        }

        if ( this.canvas && this.canvas.parentNode ) {
            this.canvas.parentNode.removeChild( this.canvas );
        }
    }

}
