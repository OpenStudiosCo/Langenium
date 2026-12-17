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

        // Open transition: flight camera pose → resting chart pose.
        this._transition = null;
        this._fromPosition = new THREE.Vector3();
        this._fromQuaternion = new THREE.Quaternion();
        this._playerWorld = new THREE.Vector3();
    }


    setControlsEnabled( enabled ) {
        if ( this.controls ) {
            // Orbit input waits for the camera to settle.
            this.controls.enabled = !! enabled && ! this._transition;
        }
    }

    /**
     * Start the chart camera at the flight camera's pose (scaled into chart
     * space, around the player's blip) and pull it out to the resting pose.
     * The sensors container crossfades in over the flight view meanwhile.
     */
    beginOpenTransition() {
        const flight = l.scenograph.cameras && l.scenograph.cameras.player;
        const playerMesh = getPlayerMesh();
        const playerBlip = this.sensors.chart.playerBlip;
        if ( ! flight || ! playerMesh || ! playerBlip || ! this.sensors.container ) {
            this.endOpenTransition();
            return;
        }

        playerMesh.getWorldPosition( this._playerWorld );
        this._fromPosition
            .subVectors( flight.position, this._playerWorld )
            .multiplyScalar( WORLD_SCALE )
            .add( playerBlip.position );
        this._fromQuaternion.copy( flight.quaternion );

        this._transition = {
            start: performance.now(),
            fromFov: flight.fov || this._homeFov,
        };
        this.setControlsEnabled( false );
        this.applyOpenTransition( 0 );
    }

    /**
     * Pose the camera and container for transition progress t (0 → 1).
     */
    applyOpenTransition( t ) {
        const eased = THREE.MathUtils.smoothstep( t, 0, 1 );
        this.camera.position.lerpVectors( this._fromPosition, this._homePosition, eased );
        this.camera.quaternion.slerpQuaternions( this._fromQuaternion, this._homeQuaternion, eased );
        this.camera.fov = THREE.MathUtils.lerp( this._transition.fromFov, this._homeFov, eased );
        this.camera.updateProjectionMatrix();
        this.sensors.container.style.opacity = String( eased );
    }

    /**
     * Settle on the resting pose and hand the camera back to orbit controls.
     */
    endOpenTransition() {
        this._transition = null;
        this.camera.position.copy( this._homePosition );
        this.camera.quaternion.copy( this._homeQuaternion );
        this.camera.fov = this._homeFov;
        this.camera.updateProjectionMatrix();
        if ( this.sensors.container ) {
            this.sensors.container.style.opacity = '';
        }
        this.setControlsEnabled( this.sensors.open );
    }

    /**
     * Advance the open transition; returns true while it still owns the camera.
     */
    updateOpenTransition() {
        if ( ! this._transition ) {
            return false;
        }

        const t = ( performance.now() - this._transition.start ) / OPEN_TRANSITION_MS;
        if ( t >= 1 ) {
            this.endOpenTransition();
            return false;
        }

        this.applyOpenTransition( t );
        return true;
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
        if ( this.updateOpenTransition() ) {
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
