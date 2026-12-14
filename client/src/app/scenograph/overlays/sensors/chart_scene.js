/***
 * @name            SensorsChartScene
 * @description     Sensors chart grid, player anchor, and view frustum
 * @namespace       l.scenograph.overlays.sensors.chart
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import {
    GRID_RADIUS,
    WORLD_SCALE,
    COLOUR_GRID,
    COLOUR_VIEW,
    COLOUR_LON,
    COLOUR_LAT,
    VIEW_FRUSTUM_NEAR,
    VIEW_FRUSTUM_FAR,
} from '@/scenograph/overlays/sensors/constants.js';
import * as THREE from 'three';

export default class SensorsChartScene {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
    }

    /**
     * Compact canvas sprite for ring degrees and LON/LAT axis names.
     */
    createGridLabel( text, colour, scaleX = 4.2, scaleY = 1.6 ) {
        const width = 128;
        const height = 64;
        const canvas = document.createElement( 'canvas' );
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext( '2d' );
        context.clearRect( 0, 0, width, height );
        context.font = '700 28px "Liberation Sans Narrow", "Arial Narrow", sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.lineWidth = 5;
        context.strokeStyle = 'rgba(0, 0, 0, 0.8)';
        context.strokeText( text, width / 2, height / 2 );
        context.fillStyle = colour;
        context.fillText( text, width / 2, height / 2 );

        const texture = new THREE.CanvasTexture( canvas );
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        const material = new THREE.SpriteMaterial( {
            map: texture,
            transparent: true,
            depthTest: false,
            depthWrite: false,
        } );
        const sprite = new THREE.Sprite( material );
        sprite.scale.set( scaleX, scaleY, 1 );
        sprite.userData.texture = texture;
        return sprite;
    }


    buildGrid() {
        const group = new THREE.Group();
        const ringPoints = [];
        const segments = 96;

        for ( let i = 0; i <= segments; i++ ) {
            const angle = ( i / segments ) * Math.PI * 2;
            ringPoints.push( new THREE.Vector3(
                Math.cos( angle ) * GRID_RADIUS,
                0,
                Math.sin( angle ) * GRID_RADIUS
            ) );
        }

        const ring = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints( ringPoints ),
            new THREE.LineBasicMaterial( { color: COLOUR_GRID, transparent: true, opacity: 0.85 } )
        );
        group.add( ring );

        // Inner concentric rings.
        for ( let ringIndex = 1; ringIndex <= 3; ringIndex++ ) {
            const radius = GRID_RADIUS * ( ringIndex / 4 );
            const points = [];
            for ( let i = 0; i <= segments; i++ ) {
                const angle = ( i / segments ) * Math.PI * 2;
                points.push( new THREE.Vector3(
                    Math.cos( angle ) * radius,
                    0,
                    Math.sin( angle ) * radius
                ) );
            }
            group.add( new THREE.Line(
                new THREE.BufferGeometry().setFromPoints( points ),
                new THREE.LineBasicMaterial( { color: COLOUR_GRID, transparent: true, opacity: 0.28 } )
            ) );
        }

        // Bearing ticks every 15°. 0 = map north (−Z).
        const labelRadius = GRID_RADIUS * 1.08;
        for ( let i = 0; i < 24; i++ ) {
            const bearingDeg = i * 15;
            const bearingRad = THREE.MathUtils.degToRad( bearingDeg );
            const x = Math.sin( bearingRad );
            const z = -Math.cos( bearingRad );
            const outer = GRID_RADIUS;
            const inner = ( bearingDeg % 90 === 0 ) ? GRID_RADIUS * 0.82 : GRID_RADIUS * 0.92;
            group.add( new THREE.Line(
                new THREE.BufferGeometry().setFromPoints( [
                    new THREE.Vector3( x * inner, 0, z * inner ),
                    new THREE.Vector3( x * outer, 0, z * outer ),
                ] ),
                new THREE.LineBasicMaterial( {
                    color: COLOUR_GRID,
                    transparent: true,
                    opacity: ( bearingDeg % 90 === 0 ) ? 0.75 : 0.4,
                } )
            ) );

            const label = this.createGridLabel(
                String( bearingDeg ),
                '#9aabff',
                bearingDeg % 90 === 0 ? 4.6 : 3.6,
                bearingDeg % 90 === 0 ? 1.7 : 1.35
            );
            label.position.set( x * labelRadius, 0.2, z * labelRadius );
            group.add( label );
        }

        // Full-diameter LON (X) and LAT (Z) axes — matches axis_orbit.
        const lonMaterial = new THREE.LineBasicMaterial( {
            color: COLOUR_LON,
            transparent: true,
            opacity: 0.7,
        } );
        const latMaterial = new THREE.LineBasicMaterial( {
            color: COLOUR_LAT,
            transparent: true,
            opacity: 0.7,
        } );
        group.add( new THREE.Line(
            new THREE.BufferGeometry().setFromPoints( [
                new THREE.Vector3( -GRID_RADIUS, 0.02, 0 ),
                new THREE.Vector3( GRID_RADIUS, 0.02, 0 ),
            ] ),
            lonMaterial
        ) );
        group.add( new THREE.Line(
            new THREE.BufferGeometry().setFromPoints( [
                new THREE.Vector3( 0, 0.02, -GRID_RADIUS ),
                new THREE.Vector3( 0, 0.02, GRID_RADIUS ),
            ] ),
            latMaterial
        ) );

        const lonLabel = this.createGridLabel( 'LON', '#ff3653', 5.2, 2 );
        lonLabel.position.set( GRID_RADIUS * 0.72, 0.35, 0 );
        group.add( lonLabel );

        const latLabel = this.createGridLabel( 'LAT', '#2c8fff', 5.2, 2 );
        latLabel.position.set( 0, 0.35, GRID_RADIUS * 0.72 );
        group.add( latLabel );

        return group;
    }


    buildPlayerBlip() {
        // Invisible chart anchor — the visible player mark is a DOM overlay icon.
        this.sensors.playerBlip = new THREE.Object3D();
        this.sensors.playerBlip.position.set( 0, 0, 0 );
        this.sensors.playerBlip.userData.sensorsBlip = true;
        this.sensors.playerBlip.userData.isPlayer = true;
        return this.sensors.playerBlip;
    }

    /**
     * Subtle wireframe view box matching the flight camera FOV / look direction.
     */
    buildViewFrustum() {
        this.sensors.viewFrustum = new THREE.Group();

        const positions = new Float32Array( 8 * 3 );
        this.sensors.viewFrustumGeom = new THREE.BufferGeometry();
        this.sensors.viewFrustumGeom.setAttribute(
            'position',
            new THREE.BufferAttribute( positions, 3 )
        );
        this.sensors.viewFrustumGeom.setIndex( [
            0, 1, 1, 2, 2, 3, 3, 0,
            4, 5, 5, 6, 6, 7, 7, 4,
            0, 4, 1, 5, 2, 6, 3, 7,
        ] );

        this.sensors.viewFrustumLines = new THREE.LineSegments(
            this.sensors.viewFrustumGeom,
            new THREE.LineBasicMaterial( {
                color: COLOUR_VIEW,
                transparent: true,
                opacity: 0.42,
                depthWrite: false,
            } )
        );
        this.sensors.viewFrustum.add( this.sensors.viewFrustumLines );

        this.sensors.viewFrustumFarGeom = new THREE.BufferGeometry();
        this.sensors.viewFrustumFarGeom.setAttribute(
            'position',
            new THREE.BufferAttribute( new Float32Array( 4 * 3 ), 3 )
        );
        this.sensors.viewFrustumFarGeom.setIndex( [ 0, 1, 2, 0, 2, 3 ] );
        this.sensors.viewFrustumFarFill = new THREE.Mesh(
            this.sensors.viewFrustumFarGeom,
            new THREE.MeshBasicMaterial( {
                color: COLOUR_VIEW,
                transparent: true,
                opacity: 0.07,
                depthWrite: false,
                side: THREE.DoubleSide,
            } )
        );
        this.sensors.viewFrustum.add( this.sensors.viewFrustumFarFill );

        return this.sensors.viewFrustum;
    }


    syncViewFrustum() {
        const cam = l.scenograph.cameras && l.scenograph.cameras.player;
        if ( ! cam || ! this.sensors.viewFrustum || ! this.sensors.viewFrustumGeom ) {
            return;
        }

        const vFov = THREE.MathUtils.degToRad( cam.fov );
        const aspect = Math.max(
            0.5,
            cam.aspect
                || ( l.scenograph.width / Math.max( 1, l.scenograph.height ) )
                || 1
        );
        const near = VIEW_FRUSTUM_NEAR;
        const far = VIEW_FRUSTUM_FAR;
        const nearH = Math.tan( vFov * 0.5 ) * near;
        const nearW = nearH * aspect;
        const farH = Math.tan( vFov * 0.5 ) * far;
        const farW = farH * aspect;

        // Camera-local space: look down -Z (Three.js convention).
        const p = this.sensors.viewFrustumGeom.attributes.position;
        p.setXYZ( 0, -nearW, nearH, -near );
        p.setXYZ( 1, nearW, nearH, -near );
        p.setXYZ( 2, nearW, -nearH, -near );
        p.setXYZ( 3, -nearW, -nearH, -near );
        p.setXYZ( 4, -farW, farH, -far );
        p.setXYZ( 5, farW, farH, -far );
        p.setXYZ( 6, farW, -farH, -far );
        p.setXYZ( 7, -farW, -farH, -far );
        p.needsUpdate = true;
        this.sensors.viewFrustumGeom.computeBoundingSphere();

        const fp = this.sensors.viewFrustumFarGeom.attributes.position;
        fp.setXYZ( 0, -farW, farH, -far );
        fp.setXYZ( 1, farW, farH, -far );
        fp.setXYZ( 2, farW, -farH, -far );
        fp.setXYZ( 3, -farW, -farH, -far );
        fp.needsUpdate = true;
        this.sensors.viewFrustumFarGeom.computeBoundingSphere();

        // Match player altitude on the chart (ignore the icon lift above the mark).
        const seaLevel = this.sensors.format.getWaterSurfaceY();
        const playerMesh = this.sensors.format.getPlayerMesh();
        let frustumY = 0;
        if ( playerMesh ) {
            playerMesh.getWorldPosition( this.sensors._playerWorld );
            frustumY = ( this.sensors._playerWorld.y - seaLevel ) * WORLD_SCALE;
        }
        this.sensors.viewFrustum.position.set( 0, frustumY, 0 );
        this.sensors.viewFrustum.quaternion.copy( cam.quaternion );
    }


    syncSize() {
        if ( ! this.sensors.canvasHost || ! this.sensors.renderer ) {
            return;
        }

        const width = Math.max( 1, this.sensors.canvasHost.clientWidth || window.innerWidth );
        const height = Math.max( 1, this.sensors.canvasHost.clientHeight || window.innerHeight );
        const pixelRatio = Math.min( window.devicePixelRatio || 1, 2 );

        this.sensors.renderer.setPixelRatio( pixelRatio );
        this.sensors.renderer.getSize( this.sensors._size );
        if ( this.sensors._size.x !== width || this.sensors._size.y !== height ) {
            this.sensors.renderer.setSize( width, height, false );
            this.sensors.camera.aspect = width / height;
            this.sensors.camera.updateProjectionMatrix();
        }
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * Chart size, view frustum, and orbit damping — before blips/markers.
     *
     * @method animate
     * @memberof SensorsChartScene
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.chart.syncSize();
        sensors.chart.syncViewFrustum();
        if ( sensors.controls ) {
            sensors.controls.update();
        }
    }

}
