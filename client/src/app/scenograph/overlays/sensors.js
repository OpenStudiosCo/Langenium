/***
 * @name            Sensors
 * @description     Modal 3D sensors overlay
 * @namespace       l.scenograph.overlays.sensors
 * @memberof        l.scenograph.overlays
 * @global
 */

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';

/**
 * Vendor libs and base class.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const GRID_RADIUS = 48;
// Same scale for contact positions and structure ghosts (~12000 world units on the disc).
const WORLD_SCALE = 0.004;
const BLIP_RADIUS = 0.9;
const PLAYER_BLIP_RADIUS = 1.15;
const DISTANCE_NUB_METRES = 10000;
const COLOUR_FRIENDLY = 0x5ec8ff;
const COLOUR_HOSTILE = 0xff6b7a;
const COLOUR_NEUTRAL = 0x8b9cff;
const COLOUR_PLAYER = 0xe8eeff;
const COLOUR_GRID = 0x5b6fd6;
const COLOUR_SELECTED = 0xb8c4ff;
const COLOUR_STRUCTURE = 0xffffff;
const COLOUR_VIEW = 0xa8b8ff;
const COLOUR_LON = 0xff3653;
const COLOUR_LAT = 0x2c8fff;
const VIEW_FRUSTUM_NEAR = 2.2;
const VIEW_FRUSTUM_FAR = 28;
const STRUCTURE_CLASSES = new Set( [
    'city',
    'extractors',
    'hangar',
    'refinery',
    'structure',
] );
// Same class → icon map as the minimap markers.
const OBJECT_ICONS = {
    bot: 'aircraft',
    cargoShip: 'ship',
    city: 'structure',
    extractors: 'structure',
    hangar: 'structure',
    missiles: 'aircraft',
    player: 'aircraft',
    refinery: 'structure',
    decoy: 'special',
};

export default class Sensors {

    constructor() {
        this.container = document.querySelector( '#game_overlay #sensors' );
        this.canvasHost = this.container
            ? this.container.querySelector( '[data-sensors-canvas]' )
            : null;
        this.panel = this.container
            ? this.container.querySelector( '[data-sensors-panel]' )
            : null;
        this.nameElement = this.container
            ? this.container.querySelector( '[data-sensors-name]' )
            : null;
        this.factionElement = this.container
            ? this.container.querySelector( '[data-sensors-faction]' )
            : null;
        this.distanceElement = this.container
            ? this.container.querySelector( '[data-sensors-distance]' )
            : null;
        this.closeButton = this.container
            ? this.container.querySelector( '[data-action="close-sensors"]' )
            : null;
        this.lockButton = this.container
            ? this.container.querySelector( '[data-action="lock-sensors-target"]' )
            : null;
        this.contactsRoot = this.container
            ? this.container.querySelector( '[data-sensors-contacts]' )
            : null;
        this.contactsBody = this.container
            ? this.container.querySelector( '[data-sensors-contacts-body]' )
            : null;
        this.contactsCount = this.container
            ? this.container.querySelector( '[data-sensors-contacts-count]' )
            : null;
        this.contactsToggle = this.container
            ? this.container.querySelector( '[data-action="toggle-sensors-contacts"]' )
            : null;

        this.open = false;
        this.contactsCollapsed = false;
        this.selectedUuid = null;
        this.selectedMesh = null;
        this.blips = {};
        this.icons = this.loadMapIcons();
        this._iconMaterials = {};
        this._size = new THREE.Vector2();
        this._worldScaleVec = new THREE.Vector3();
        this._pointer = new THREE.Vector2();
        this._raycaster = new THREE.Raycaster();
        this._offset = new THREE.Vector3();
        this._groundPoint = new THREE.Vector3();
        this._labelMid = new THREE.Vector3();
        this._lineStart = new THREE.Vector3();
        this._lineEnd = new THREE.Vector3();
        this._guideTarget = new THREE.Vector3();
        this._worldPos = new THREE.Vector3();
        this._playerWorld = new THREE.Vector3();
        this._worldQuat = new THREE.Quaternion();
        this._box = new THREE.Box3();
        this._boxSize = new THREE.Vector3();

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera( 50, 1, 0.1, 2000 );
        this.camera.up.set( 0, 1, 0 );
        this.camera.position.set( 0, 42, 72 );
        this.camera.lookAt( 0, 0, 0 );

        this.blipRoot = new THREE.Group();
        this.scene.add( this.blipRoot );
        this.scene.add( this.buildGrid() );
        this.scene.add( this.buildPlayerBlip() );
        this.scene.add( this.buildViewFrustum() );
        this.scene.add( this.buildSelectionGuide() );

        this.canvas = document.createElement( 'canvas' );
        if ( this.canvasHost ) {
            this.canvasHost.appendChild( this.canvas );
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
        this.controls.minDistance = 28;
        this.controls.maxDistance = 140;
        this.controls.maxPolarAngle = Math.PI * 0.48;
        this.controls.target.set( 0, 0, 0 );
        this.controls.enabled = false;

        this.bindEvents();
        this.close();
    }

    /**
     * Freeze flight controls while the sensors modal is open.
     */
    blocksInput() {
        return this.open;
    }

    /**
     * Selection range stem: planar run, elevation stem, and (when elevated)
     * a direct diagonal with distance labels on each segment.
     */
    buildSelectionGuide() {
        this.selectionGuide = new THREE.Group();
        this.selectionGuide.visible = false;

        const lineMaterial = new THREE.LineBasicMaterial( {
            color: COLOUR_SELECTED,
            transparent: true,
            opacity: 0.9,
        } );

        this.selectionGroundGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.selectionGroundLine = new THREE.Line( this.selectionGroundGeom, lineMaterial );
        this.selectionGuide.add( this.selectionGroundLine );

        this.selectionVerticalGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.selectionVerticalLine = new THREE.Line(
            this.selectionVerticalGeom,
            lineMaterial.clone()
        );
        this.selectionGuide.add( this.selectionVerticalLine );

        this.selectionDiagonalGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.selectionDiagonalLine = new THREE.Line(
            this.selectionDiagonalGeom,
            lineMaterial.clone()
        );
        this.selectionDiagonalLine.material.opacity = 0.7;
        this.selectionGuide.add( this.selectionDiagonalLine );

        this.selectionPlanarLabel = this.createDistanceLabel();
        this.selectionVerticalLabel = this.createDistanceLabel();
        this.selectionDirectLabel = this.createDistanceLabel();
        this.selectionGuide.add( this.selectionPlanarLabel );
        this.selectionGuide.add( this.selectionVerticalLabel );
        this.selectionGuide.add( this.selectionDirectLabel );

        this.selectionNubs = new THREE.Group();
        this.selectionGuide.add( this.selectionNubs );
        this._nubPool = [];

        return this.selectionGuide;
    }

    /**
     * Short cross-tick reused along distance guides every 10 km of true range.
     */
    createDistanceNub() {
        const half = 0.55;
        const geometry = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( -half, 0, 0 ),
            new THREE.Vector3( half, 0, 0 ),
            new THREE.Vector3( 0, 0, -half ),
            new THREE.Vector3( 0, 0, half ),
        ] );
        const material = new THREE.LineBasicMaterial( {
            color: COLOUR_SELECTED,
            transparent: true,
            opacity: 0.85,
        } );
        const nub = new THREE.LineSegments( geometry, material );
        nub.visible = false;
        return nub;
    }

    clearDistanceNubs() {
        if ( ! this.selectionNubs ) {
            return;
        }
        for ( let i = 0; i < this._nubPool.length; i++ ) {
            this._nubPool[ i ].visible = false;
        }
    }

    /**
     * Place nubs along a sensors-space segment for every 10 km of world range.
     */
    placeDistanceNubs( from, to, worldLength, startPoolIndex ) {
        if ( ! this.selectionNubs || worldLength < DISTANCE_NUB_METRES ) {
            return startPoolIndex;
        }

        const visualLength = from.distanceTo( to );
        if ( visualLength < 0.05 ) {
            return startPoolIndex;
        }

        const nubCount = Math.floor( worldLength / DISTANCE_NUB_METRES );
        let poolIndex = startPoolIndex;

        for ( let i = 1; i <= nubCount; i++ ) {
            const worldAlong = i * DISTANCE_NUB_METRES;
            if ( worldAlong >= worldLength ) {
                break;
            }
            const t = worldAlong / worldLength;
            if ( ! this._nubPool[ poolIndex ] ) {
                const nub = this.createDistanceNub();
                this._nubPool[ poolIndex ] = nub;
                this.selectionNubs.add( nub );
            }
            const nub = this._nubPool[ poolIndex ];
            nub.position.lerpVectors( from, to, t );
            nub.visible = true;
            poolIndex += 1;
        }

        return poolIndex;
    }

    createDistanceLabel() {
        const width = 256;
        const height = 64;
        const canvas = document.createElement( 'canvas' );
        canvas.width = width;
        canvas.height = height;
        const texture = new THREE.CanvasTexture( canvas );
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;

        const material = new THREE.SpriteMaterial( {
            map: texture,
            transparent: true,
            depthTest: false,
        } );
        const sprite = new THREE.Sprite( material );
        sprite.scale.set( 10, 2.5, 1 );
        sprite.userData.canvas = canvas;
        sprite.userData.texture = texture;
        sprite.visible = false;
        return sprite;
    }

    setDistanceLabelText( sprite, text ) {
        if ( ! sprite ) {
            return;
        }

        if ( sprite.userData.labelText === text ) {
            sprite.visible = true;
            return;
        }
        sprite.userData.labelText = text;

        const canvas = sprite.userData.canvas;
        const texture = sprite.userData.texture;
        const context = canvas.getContext( '2d' );
        context.clearRect( 0, 0, canvas.width, canvas.height );
        context.font = '700 28px "Liberation Sans Narrow", "Arial Narrow", sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = 'rgba(8, 12, 36, 0.72)';
        const metrics = context.measureText( text );
        const padX = 16;
        const boxW = Math.min( canvas.width - 8, metrics.width + padX * 2 );
        const boxH = 36;
        context.fillRect(
            ( canvas.width - boxW ) / 2,
            ( canvas.height - boxH ) / 2,
            boxW,
            boxH
        );
        context.strokeStyle = 'rgba(184, 196, 255, 0.85)';
        context.lineWidth = 2;
        context.strokeRect(
            ( canvas.width - boxW ) / 2,
            ( canvas.height - boxH ) / 2,
            boxW,
            boxH
        );
        context.fillStyle = '#e8eeff';
        context.fillText( text, canvas.width / 2, canvas.height / 2 );
        texture.needsUpdate = true;
        sprite.visible = true;
    }

    setLineEndpoints( geometry, a, b ) {
        const positions = geometry.attributes.position;
        positions.setXYZ( 0, a.x, a.y, a.z );
        positions.setXYZ( 1, b.x, b.y, b.z );
        positions.needsUpdate = true;
        geometry.computeBoundingSphere();
    }

    /**
     * World-space planar / vertical / direct ranges for the selected contact.
     */
    getSelectionWorldRanges() {
        const playerMesh = this.getPlayerMesh();
        const mesh = this.selectedMesh;
        if ( ! playerMesh || ! mesh ) {
            return { planar: 0, vertical: 0, direct: 0 };
        }

        mesh.getWorldPosition( this._worldPos );
        playerMesh.getWorldPosition( this._playerWorld );
        const displayY = this.isWellMesh( mesh )
            ? this.getWaterSurfaceY()
            : this._worldPos.y;
        const dx = this._worldPos.x - this._playerWorld.x;
        const dy = displayY - this._playerWorld.y;
        const dz = this._worldPos.z - this._playerWorld.z;

        return {
            planar: Math.sqrt( dx * dx + dz * dz ),
            vertical: Math.abs( dy ),
            direct: Math.sqrt( dx * dx + dy * dy + dz * dz ),
        };
    }

    syncSelectionGuide( blip ) {
        if ( ! this.selectionGuide || ! blip ) {
            if ( this.selectionGuide ) {
                this.selectionGuide.visible = false;
            }
            this.clearDistanceNubs();
            return;
        }

        // Wells guide to the water-mouth mark; other contacts use the blip origin.
        const targetPos = blip.userData.guidePosition
            ? this._guideTarget.copy( blip.userData.guidePosition )
            : blip.position;
        const ranges = this.getSelectionWorldRanges();
        this._groundPoint.set( targetPos.x, 0, targetPos.z );
        this.clearDistanceNubs();
        let nubIndex = 0;

        // Planar run: player origin → ground mark under the contact.
        this._lineStart.set( 0, 0.05, 0 );
        this._lineEnd.set( targetPos.x, 0.05, targetPos.z );
        this.setLineEndpoints( this.selectionGroundGeom, this._lineStart, this._lineEnd );
        nubIndex = this.placeDistanceNubs(
            this._lineStart,
            this._lineEnd,
            ranges.planar,
            nubIndex
        );

        this._labelMid.set( targetPos.x * 0.5, 0.8, targetPos.z * 0.5 );
        this.selectionPlanarLabel.position.copy( this._labelMid );
        this.setDistanceLabelText(
            this.selectionPlanarLabel,
            this.formatDistance( ranges.planar )
        );

        // Elevation stem + direct diagonal when the contact is above/below the plane.
        const elevation = Math.abs( targetPos.y );
        if ( elevation > 0.15 ) {
            this.selectionVerticalLine.visible = true;
            this.setLineEndpoints(
                this.selectionVerticalGeom,
                this._groundPoint,
                targetPos
            );
            nubIndex = this.placeDistanceNubs(
                this._groundPoint,
                targetPos,
                ranges.vertical,
                nubIndex
            );
            this._labelMid.set(
                targetPos.x,
                targetPos.y * 0.5,
                targetPos.z
            );
            this.selectionVerticalLabel.position.copy( this._labelMid );
            this.setDistanceLabelText(
                this.selectionVerticalLabel,
                this.formatDistance( ranges.vertical )
            );

            this._lineStart.set( 0, 0, 0 );
            this.setLineEndpoints(
                this.selectionDiagonalGeom,
                this._lineStart,
                targetPos
            );
            this.placeDistanceNubs(
                this._lineStart,
                targetPos,
                ranges.direct,
                nubIndex
            );
            this.selectionDiagonalLine.visible = true;
            this._labelMid.set(
                targetPos.x * 0.5,
                targetPos.y * 0.5,
                targetPos.z * 0.5
            );
            // Nudge the direct label off the diagonal slightly so it stays readable.
            this._labelMid.y += 1.2;
            this.selectionDirectLabel.position.copy( this._labelMid );
            this.setDistanceLabelText(
                this.selectionDirectLabel,
                this.formatDistance( ranges.direct )
            );
        }
        else {
            this.selectionVerticalLine.visible = false;
            this.selectionDiagonalLine.visible = false;
            this.selectionVerticalLabel.visible = false;
            this.selectionDirectLabel.visible = false;
        }

        this.selectionGuide.visible = true;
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
        const geometry = new THREE.SphereGeometry( PLAYER_BLIP_RADIUS, 16, 12 );
        const material = new THREE.MeshBasicMaterial( {
            color: COLOUR_PLAYER,
            transparent: true,
            opacity: 0.9,
        } );
        this.playerBlip = new THREE.Mesh( geometry, material );
        this.playerBlip.position.set( 0, 0, 0 );
        this.playerBlip.userData.sensorsBlip = true;
        this.playerBlip.userData.isPlayer = true;
        return this.playerBlip;
    }

    /**
     * Subtle wireframe view box matching the flight camera FOV / look direction.
     */
    buildViewFrustum() {
        this.viewFrustum = new THREE.Group();

        const positions = new Float32Array( 8 * 3 );
        this.viewFrustumGeom = new THREE.BufferGeometry();
        this.viewFrustumGeom.setAttribute(
            'position',
            new THREE.BufferAttribute( positions, 3 )
        );
        this.viewFrustumGeom.setIndex( [
            0, 1, 1, 2, 2, 3, 3, 0,
            4, 5, 5, 6, 6, 7, 7, 4,
            0, 4, 1, 5, 2, 6, 3, 7,
        ] );

        this.viewFrustumLines = new THREE.LineSegments(
            this.viewFrustumGeom,
            new THREE.LineBasicMaterial( {
                color: COLOUR_VIEW,
                transparent: true,
                opacity: 0.42,
                depthWrite: false,
            } )
        );
        this.viewFrustum.add( this.viewFrustumLines );

        this.viewFrustumFarGeom = new THREE.BufferGeometry();
        this.viewFrustumFarGeom.setAttribute(
            'position',
            new THREE.BufferAttribute( new Float32Array( 4 * 3 ), 3 )
        );
        this.viewFrustumFarGeom.setIndex( [ 0, 1, 2, 0, 2, 3 ] );
        this.viewFrustumFarFill = new THREE.Mesh(
            this.viewFrustumFarGeom,
            new THREE.MeshBasicMaterial( {
                color: COLOUR_VIEW,
                transparent: true,
                opacity: 0.07,
                depthWrite: false,
                side: THREE.DoubleSide,
            } )
        );
        this.viewFrustum.add( this.viewFrustumFarFill );

        return this.viewFrustum;
    }

    syncViewFrustum() {
        const cam = l.scenograph.cameras && l.scenograph.cameras.player;
        if ( ! cam || ! this.viewFrustum || ! this.viewFrustumGeom ) {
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
        const p = this.viewFrustumGeom.attributes.position;
        p.setXYZ( 0, -nearW, nearH, -near );
        p.setXYZ( 1, nearW, nearH, -near );
        p.setXYZ( 2, nearW, -nearH, -near );
        p.setXYZ( 3, -nearW, -nearH, -near );
        p.setXYZ( 4, -farW, farH, -far );
        p.setXYZ( 5, farW, farH, -far );
        p.setXYZ( 6, farW, -farH, -far );
        p.setXYZ( 7, -farW, -farH, -far );
        p.needsUpdate = true;
        this.viewFrustumGeom.computeBoundingSphere();

        const fp = this.viewFrustumFarGeom.attributes.position;
        fp.setXYZ( 0, -farW, farH, -far );
        fp.setXYZ( 1, farW, farH, -far );
        fp.setXYZ( 2, farW, -farH, -far );
        fp.setXYZ( 3, -farW, -farH, -far );
        fp.needsUpdate = true;
        this.viewFrustumFarGeom.computeBoundingSphere();

        this.viewFrustum.position.set( 0, 0, 0 );
        this.viewFrustum.quaternion.copy( cam.quaternion );
    }

    bindEvents() {
        this._onClose = ( event ) => {
            event.preventDefault();
            this.close();
        };

        this._onLock = ( event ) => {
            event.preventDefault();
            this.lockSelected();
        };

        this._pointerDownX = 0;
        this._pointerDownY = 0;
        this._pointerMoved = false;

        this._onPointerDown = ( event ) => {
            if ( ! this.open ) {
                return;
            }
            this._pointerDownX = event.clientX;
            this._pointerDownY = event.clientY;
            this._pointerMoved = false;
        };

        this._onPointerMove = ( event ) => {
            if ( ! this.open ) {
                return;
            }
            const dx = event.clientX - this._pointerDownX;
            const dy = event.clientY - this._pointerDownY;
            if ( ( dx * dx + dy * dy ) > 16 ) {
                this._pointerMoved = true;
            }
        };

        this._onPointerUp = ( event ) => {
            if ( ! this.open || this._pointerMoved ) {
                return;
            }
            // Click without drag selects a blip; drag is left to OrbitControls.
            this.pickAt( event.clientX, event.clientY );
        };

        this._onKeyDown = ( event ) => {
            if ( ! this.open ) {
                return;
            }
            if ( event.key === 'Escape' ) {
                event.preventDefault();
                this.close();
            }
        };

        this._onResize = () => {
            this.syncSize();
        };

        this._onContactsClick = ( event ) => {
            if ( ! this.open ) {
                return;
            }
            const row = event.target.closest( '[data-sensors-contact]' );
            if ( ! row || ! row.dataset.uuid ) {
                return;
            }
            event.preventDefault();
            const blip = this.blips[ row.dataset.uuid ];
            if ( blip ) {
                this.selectBlip( blip );
            }
        };

        this._onContactsToggle = ( event ) => {
            event.preventDefault();
            this.setContactsCollapsed( ! this.contactsCollapsed );
        };

        if ( this.closeButton ) {
            this.closeButton.addEventListener( 'click', this._onClose );
        }
        if ( this.lockButton ) {
            this.lockButton.addEventListener( 'click', this._onLock );
        }
        if ( this.contactsToggle ) {
            this.contactsToggle.addEventListener( 'click', this._onContactsToggle );
        }
        if ( this.contactsBody ) {
            this.contactsBody.addEventListener( 'click', this._onContactsClick );
        }
        if ( this.canvas ) {
            this.canvas.addEventListener( 'pointerdown', this._onPointerDown );
            this.canvas.addEventListener( 'pointermove', this._onPointerMove );
            this.canvas.addEventListener( 'pointerup', this._onPointerUp );
        }
        window.addEventListener( 'keydown', this._onKeyDown );
        window.addEventListener( 'resize', this._onResize );
    }

    openOverlay() {
        if ( ! this.container ) {
            return;
        }

        this.open = true;
        this.container.hidden = false;
        this.controls.enabled = true;
        // Compact by default on narrow / short viewports so the map stays readable.
        this.setContactsCollapsed( this.preferCollapsedContacts() );
        this.syncSize();
        this.syncBlips();
        this.syncContactsTable();
        this.ensureContactsRefresh();
        this.restoreSelectionOnOpen();
        this.controls.update();
        this.renderer.render( this.scene, this.camera );

        // Suspend flight OrbitControls while the modal owns the viewport.
        if ( l.scenograph.overlays && l.scenograph.overlays.axis_orbit ) {
            l.scenograph.overlays.axis_orbit.setControlsEnabled( false );
        }
    }

    preferCollapsedContacts() {
        if ( typeof window.matchMedia !== 'function' ) {
            return false;
        }
        return window.matchMedia( '(max-width: 900px), (max-height: 700px)' ).matches;
    }

    setContactsCollapsed( collapsed ) {
        this.contactsCollapsed = !! collapsed;
        if ( this.contactsRoot ) {
            this.contactsRoot.dataset.collapsed = this.contactsCollapsed ? 'true' : 'false';
        }
        if ( this.contactsToggle ) {
            this.contactsToggle.setAttribute(
                'aria-expanded',
                this.contactsCollapsed ? 'false' : 'true'
            );
        }
    }

    /**
     * Reopen with the visual lock (preferred) or the prior sensors selection.
     */
    restoreSelectionOnOpen() {
        const player = l.scenograph.actors && l.scenograph.actors.player;
        const lockedMesh = player && player.visualLockTarget
            ? player.visualLockTarget
            : null;

        if ( lockedMesh && this.blips[ lockedMesh.uuid ] ) {
            this.selectBlip( this.blips[ lockedMesh.uuid ] );
            return;
        }

        if ( this.selectedUuid && this.blips[ this.selectedUuid ] ) {
            this.selectBlip( this.blips[ this.selectedUuid ] );
            return;
        }

        // Prior selection left the contact set; drop the stale panel state.
        if ( this.selectedUuid && ! this.blips[ this.selectedUuid ] ) {
            this.clearSelection();
        }
    }

    close() {
        this.open = false;
        this.removeContactsRefresh();
        if ( this.container ) {
            this.container.hidden = true;
        }
        if ( this.controls ) {
            this.controls.enabled = false;
        }
        // Keep selectedUuid / selectedMesh so reopen can restore the distance guide.

        if (
            l.scenograph
            && l.scenograph.overlays
            && l.scenograph.overlays.axis_orbit
            && ! l.scenograph.overlays.axis_orbit.container.hidden
        ) {
            l.scenograph.overlays.axis_orbit.setControlsEnabled( true );
        }
    }

    syncSize() {
        if ( ! this.canvasHost || ! this.renderer ) {
            return;
        }

        const width = Math.max( 1, this.canvasHost.clientWidth || window.innerWidth );
        const height = Math.max( 1, this.canvasHost.clientHeight || window.innerHeight );
        const pixelRatio = Math.min( window.devicePixelRatio || 1, 2 );

        this.renderer.setPixelRatio( pixelRatio );
        this.renderer.getSize( this._size );
        if ( this._size.x !== width || this._size.y !== height ) {
            this.renderer.setSize( width, height, false );
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
        }
    }

    getPlayerMesh() {
        return l.scenograph.actors
            && l.scenograph.actors.player
            && l.scenograph.actors.player.vehicle
            && l.scenograph.actors.player.vehicle.mesh;
    }

    getScannerTargets() {
        const playerMesh = this.getPlayerMesh();
        const scanners = playerMesh
            && playerMesh.userData
            && playerMesh.userData.actor
            && playerMesh.userData.actor.scanners;
        return scanners && scanners.targets ? scanners.targets : [];
    }

    isStructureMesh( mesh ) {
        if ( ! mesh || ! mesh.userData ) {
            return false;
        }
        return STRUCTURE_CLASSES.has( mesh.userData.objectClass );
    }

    /**
     * Ocean wells sit far below the surface in the world; sensors places their
     * mouth on the water while the shaft still reads below the plane.
     */
    isWellMesh( mesh ) {
        return !!(
            mesh
            && mesh.userData
            && mesh.userData.objectClass === 'extractors'
        );
    }

    getWaterSurfaceY() {
        const water = l.current_scene
            && l.current_scene.objects
            && l.current_scene.objects.ocean
            && l.current_scene.objects.ocean.water;
        if ( water && typeof water.position.y === 'number' ) {
            return water.position.y;
        }
        // Flight floor / ocean surface convention in the sim.
        return 1;
    }

    /**
     * World Y for a well's sensors ghost root so the shaft mouth sits on the water.
     */
    getWellDisplayRootY( mesh ) {
        const waterY = this.getWaterSurfaceY();
        mesh.getWorldPosition( this._worldPos );
        if ( typeof mesh.userData.sensorsWellTopOffset !== 'number' ) {
            mesh.updateWorldMatrix( true, true );
            this._box.setFromObject( mesh );
            mesh.userData.sensorsWellTopOffset = this._box.max.y - this._worldPos.y;
        }
        return waterY - mesh.userData.sensorsWellTopOffset;
    }

    /**
     * Minimap SVG icons (structure square, aircraft chevron, …).
     */
    loadMapIcons() {
        const icons = {};
        const template = document.querySelector( '#templates #map_icons' );
        if ( ! template ) {
            return icons;
        }
        const host = document.createElement( 'div' );
        host.innerHTML = template.innerHTML;
        const names = [ 'aircraft', 'ship', 'special', 'structure' ];
        for ( let i = 0; i < names.length; i++ ) {
            const node = host.querySelector( '.' + names[ i ] );
            if ( node ) {
                icons[ names[ i ] ] = node.innerHTML;
            }
        }
        return icons;
    }

    /**
     * Icon key matching the minimap marker for this contact.
     */
    iconNameForMesh( mesh ) {
        const objectClass = mesh && mesh.userData && mesh.userData.objectClass;
        return OBJECT_ICONS[ objectClass ] || 'aircraft';
    }

    /**
     * Shared SpriteMaterial for a minimap icon (white stroke, tinted per faction).
     */
    iconMaterial( iconName ) {
        if ( this._iconMaterials[ iconName ] ) {
            return this._iconMaterials[ iconName ];
        }
        const svg = this.icons[ iconName ];
        if ( ! svg ) {
            return null;
        }
        const tintable = String( svg ).replace( /stroke:\s*#00FF00/gi, 'stroke:#ffffff' );
        const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent( tintable );
        const texture = new THREE.TextureLoader().load( url );
        if ( 'colorSpace' in texture ) {
            texture.colorSpace = THREE.SRGBColorSpace;
        }
        const material = new THREE.SpriteMaterial( {
            map: texture,
            transparent: true,
            depthTest: true,
            depthWrite: false,
        } );
        this._iconMaterials[ iconName ] = material;
        return material;
    }

    /**
     * Billboard marker using the same SVG family as the minimap.
     */
    createIconSprite( iconName, colour ) {
        const base = this.iconMaterial( iconName );
        if ( ! base ) {
            return null;
        }
        const material = base.clone();
        material.color.setHex( colour );
        const sprite = new THREE.Sprite( material );
        sprite.scale.set( 2.6, 2.6, 1 );
        sprite.userData.sensorsIconSprite = true;
        return sprite;
    }

    /**
     * Root scale so structure ghosts match contact positions (true WORLD_SCALE).
     * Compensates when the source mesh inherits parent world scale the clone lacks.
     */
    resolveStructureGhostScale( sourceMesh, blip ) {
        if ( typeof blip.userData.sensorsGhostScale === 'number' ) {
            return blip.userData.sensorsGhostScale;
        }

        sourceMesh.updateWorldMatrix( true, false );
        sourceMesh.getWorldScale( this._worldScaleVec );
        const avgWorld = (
            Math.abs( this._worldScaleVec.x )
            + Math.abs( this._worldScaleVec.y )
            + Math.abs( this._worldScaleVec.z )
        ) / 3 || 1;
        const avgLocal = (
            Math.abs( sourceMesh.scale.x )
            + Math.abs( sourceMesh.scale.y )
            + Math.abs( sourceMesh.scale.z )
        ) / 3 || 1;

        const ghostScale = WORLD_SCALE * ( avgWorld / avgLocal );
        blip.userData.sensorsGhostScale = ghostScale;
        return ghostScale;
    }

    /**
     * Scanner contacts plus scene structures that may not be weapon-targetable.
     */
    getSensorContacts() {
        const contacts = [];
        const seen = {};
        const targets = this.getScannerTargets();

        for ( let i = 0; i < targets.length; i++ ) {
            const mesh = targets[ i ] && targets[ i ].mesh;
            if ( ! mesh || seen[ mesh.uuid ] ) {
                continue;
            }
            seen[ mesh.uuid ] = true;
            contacts.push( mesh );
        }

        const addContact = ( mesh ) => {
            if ( ! mesh || seen[ mesh.uuid ] ) {
                return;
            }
            seen[ mesh.uuid ] = true;
            contacts.push( mesh );
        };

        const scene = l.current_scene && l.current_scene.scene;
        if ( scene && scene.children ) {
            for ( let i = 0; i < scene.children.length; i++ ) {
                const child = scene.children[ i ];
                if ( this.isStructureMesh( child ) ) {
                    addContact( child );
                }
            }
        }

        // Refinery registry — instances may not always sit on the scene root.
        const refineries = l.scenograph.objects
            && l.scenograph.objects.structures
            && l.scenograph.objects.structures.refinery
            && l.scenograph.objects.structures.refinery.instances;
        if ( refineries ) {
            for ( let i = 0; i < refineries.length; i++ ) {
                addContact( refineries[ i ] );
            }
        }

        return contacts;
    }

    factionLabel( playerObject, targetObject ) {
        if ( ! targetObject || ! targetObject.hasOwnProperty( 'standing' ) ) {
            return 'Unknown';
        }

        if (
            playerObject
            && playerObject.hasOwnProperty( 'standing' )
            && targetObject.standing === playerObject.standing
        ) {
            return 'Friendly';
        }

        if ( targetObject.standing === 0 ) {
            return 'Neutral';
        }

        return 'Hostile';
    }

    blipColour( playerObject, targetObject ) {
        const faction = this.factionLabel( playerObject, targetObject );
        if ( faction === 'Friendly' ) {
            return COLOUR_FRIENDLY;
        }
        if ( faction === 'Hostile' ) {
            return COLOUR_HOSTILE;
        }
        return COLOUR_NEUTRAL;
    }

    formatDistance( meters ) {
        if ( meters > 1000 ) {
            return ( Math.round( meters / 10 ) / 100 ) + 'km';
        }
        return Math.round( meters ) + 'm';
    }

    displayName( mesh ) {
        if ( ! mesh ) {
            return 'Unknown';
        }
        if ( mesh.name ) {
            return mesh.name;
        }
        if ( mesh.userData && mesh.userData.objectClass ) {
            return mesh.userData.objectClass;
        }
        return 'Unknown';
    }

    /**
     * Coarse contact type label for the sensors contacts table.
     */
    displayType( mesh ) {
        if ( ! mesh || ! mesh.userData ) {
            return 'Unknown';
        }

        const objectClass = mesh.userData.objectClass;
        switch ( objectClass ) {
            case 'city':
                return 'City';
            case 'refinery':
                return 'Refinery';
            case 'extractors':
                return 'Well';
            case 'hangar':
                return 'Hangar';
            case 'structure':
                return 'Structure';
            case 'missiles':
                return 'Missile';
            case 'decoy':
                return 'Decoy';
            case 'bot':
            case 'player':
                return 'Aircraft';
            case 'cargoShip':
                return 'Ship';
            default:
                break;
        }

        if ( mesh.userData.object && typeof mesh.userData.object.hitPoints === 'number' ) {
            return 'Aircraft';
        }

        return objectClass
            ? objectClass.charAt( 0 ).toUpperCase() + objectClass.slice( 1 )
            : 'Unknown';
    }

    /**
     * Type cell: minimap icon, double space, then type name (e.g. square + Refinery).
     */
    formatTypeCell( mesh ) {
        const typeName = this.displayType( mesh );
        const iconName = this.iconNameForMesh( mesh );
        const iconSvg = this.icons[ iconName ] || '';
        return '<span class="sensors_type_icon sensors_type_icon-'
            + this.escapeHtml( iconName )
            + '" aria-hidden="true">'
            + iconSvg
            + '</span>  '
            + this.escapeHtml( typeName );
    }

    applyGhostMaterials( root, colour, opacity ) {
        root.traverse( ( child ) => {
            if ( ! child.isMesh ) {
                return;
            }
            child.material = new THREE.MeshBasicMaterial( {
                color: colour,
                transparent: true,
                opacity: opacity,
                depthWrite: false,
            } );
            child.userData.sensorsOwnedMaterial = true;
            child.castShadow = false;
            child.receiveShadow = false;
        } );
    }

    tintGhostMaterials( root, colour, opacity ) {
        root.traverse( ( child ) => {
            if ( ! child.isMesh || ! child.material || ! child.userData.sensorsOwnedMaterial ) {
                return;
            }
            child.material.color.setHex( colour );
            child.material.opacity = opacity;
        } );
    }

    ensureBlip( uuid, sourceMesh, colour ) {
        let blip = this.blips[ uuid ];
        const wantsStructure = this.isStructureMesh( sourceMesh );

        if ( blip && !! blip.userData.isStructureGhost !== wantsStructure ) {
            this.removeBlip( uuid );
            blip = null;
        }

        if ( blip ) {
            if ( blip.userData.isStructureGhost ) {
                this.tintGhostMaterials(
                    blip,
                    colour === COLOUR_SELECTED ? COLOUR_SELECTED : COLOUR_STRUCTURE,
                    colour === COLOUR_SELECTED ? 0.95 : 0.78
                );
                if ( blip.userData.iconSprite && blip.userData.iconSprite.material ) {
                    blip.userData.iconSprite.material.color.setHex(
                        colour === COLOUR_SELECTED ? COLOUR_SELECTED : COLOUR_STRUCTURE
                    );
                }
            }
            else if ( blip.material ) {
                blip.material.color.setHex( colour );
                blip.material.opacity = colour === COLOUR_SELECTED ? 1 : 0.92;
            }
            return blip;
        }

        const iconName = this.iconNameForMesh( sourceMesh );

        if ( wantsStructure ) {
            blip = sourceMesh.clone( true );
            blip.userData = {
                sensorsBlip: true,
                isStructureGhost: true,
                targetUuid: uuid,
            };
            this.applyGhostMaterials( blip, COLOUR_STRUCTURE, 0.78 );
            // Drop non-mesh helpers that came along with the clone.
            const removeList = [];
            blip.traverse( ( child ) => {
                if ( child.isLight || child.isCamera || child.isLine || child.isSprite ) {
                    removeList.push( child );
                }
            } );
            for ( let i = 0; i < removeList.length; i++ ) {
                if ( removeList[ i ].parent ) {
                    removeList[ i ].parent.remove( removeList[ i ] );
                }
            }

            // Minimap structure square as a fixed-size billboard above the ghost.
            const iconSprite = this.createIconSprite( iconName, COLOUR_STRUCTURE );
            if ( iconSprite ) {
                blip.userData.iconSprite = iconSprite;
                this.blipRoot.add( iconSprite );
            }
        }
        else {
            // Craft / missiles: same chevron / ship icons as the minimap.
            blip = this.createIconSprite( iconName, colour );
            if ( ! blip ) {
                const geometry = new THREE.SphereGeometry( BLIP_RADIUS, 12, 10 );
                const material = new THREE.MeshBasicMaterial( {
                    color: colour,
                    transparent: true,
                    opacity: 0.82,
                } );
                blip = new THREE.Mesh( geometry, material );
            }
            blip.userData.sensorsBlip = true;
            blip.userData.isStructureGhost = false;
            blip.userData.targetUuid = uuid;
        }

        this.blipRoot.add( blip );
        this.blips[ uuid ] = blip;
        return blip;
    }

    disposeObject3D( root ) {
        root.traverse( ( child ) => {
            if ( child.geometry && child.geometry.dispose ) {
                // Sphere blips own their geometry; structure ghosts share source buffers — only dispose spheres.
                if ( ! root.userData.isStructureGhost ) {
                    child.geometry.dispose();
                }
            }
            if ( child.material ) {
                if ( child.userData.sensorsOwnedMaterial || ! root.userData.isStructureGhost ) {
                    if ( Array.isArray( child.material ) ) {
                        child.material.forEach( ( material ) => material.dispose && material.dispose() );
                    }
                    else if ( child.material.dispose ) {
                        child.material.dispose();
                    }
                }
            }
        } );
    }

    removeBlip( uuid ) {
        const blip = this.blips[ uuid ];
        if ( ! blip ) {
            return;
        }
        if ( blip.userData.iconSprite ) {
            this.blipRoot.remove( blip.userData.iconSprite );
            if ( blip.userData.iconSprite.material ) {
                blip.userData.iconSprite.material.dispose();
            }
            blip.userData.iconSprite = null;
        }
        this.blipRoot.remove( blip );
        this.disposeObject3D( blip );
        delete this.blips[ uuid ];
    }

    syncBlips() {
        const playerMesh = this.getPlayerMesh();
        if ( ! playerMesh ) {
            return;
        }

        const playerObject = playerMesh.userData && playerMesh.userData.object;
        const contacts = this.getSensorContacts();
        const seen = {};

        for ( let i = 0; i < contacts.length; i++ ) {
            const mesh = contacts[ i ];
            if ( ! mesh ) {
                continue;
            }

            const uuid = mesh.uuid;
            seen[ uuid ] = true;

            const isWell = this.isWellMesh( mesh );
            mesh.getWorldPosition( this._worldPos );
            playerMesh.getWorldPosition( this._playerWorld );
            mesh.getWorldQuaternion( this._worldQuat );

            const displayRootY = isWell
                ? this.getWellDisplayRootY( mesh )
                : this._worldPos.y;
            const surfaceY = isWell ? this.getWaterSurfaceY() : this._worldPos.y;
            this._offset.set(
                this._worldPos.x - this._playerWorld.x,
                displayRootY - this._playerWorld.y,
                this._worldPos.z - this._playerWorld.z
            );
            this._offset.multiplyScalar( WORLD_SCALE );

            // Soft clamp to the tactical disc while preserving direction.
            const planar = Math.sqrt(
                this._offset.x * this._offset.x + this._offset.z * this._offset.z
            );
            if ( planar > GRID_RADIUS * 0.95 ) {
                const scale = ( GRID_RADIUS * 0.95 ) / planar;
                this._offset.x *= scale;
                this._offset.z *= scale;
            }

            const object = mesh.userData && mesh.userData.object;
            const selected = uuid === this.selectedUuid;
            const colour = selected
                ? COLOUR_SELECTED
                : ( this.isStructureMesh( mesh )
                    ? COLOUR_STRUCTURE
                    : this.blipColour( playerObject, object ) );
            const blip = this.ensureBlip( uuid, mesh, colour );
            blip.position.copy( this._offset );
            blip.quaternion.copy( this._worldQuat );
            blip.userData.mesh = mesh;
            // Surface mark distance for wells (mouth on the water, not the shaft tip).
            this._lineStart.set( this._worldPos.x, surfaceY, this._worldPos.z );
            blip.userData.worldDistance = this._lineStart.distanceTo( this._playerWorld );
            if ( ! blip.userData.guidePosition ) {
                blip.userData.guidePosition = new THREE.Vector3();
            }
            // Selection stems aim at the water mouth for wells, blip origin otherwise.
            blip.userData.guidePosition.set(
                this._offset.x,
                isWell
                    ? ( surfaceY - this._playerWorld.y ) * WORLD_SCALE
                    : this._offset.y,
                this._offset.z
            );

            if ( blip.userData.isStructureGhost ) {
                // True map scale — same WORLD_SCALE as positions (no soft-cap distortion).
                const ghostScale = this.resolveStructureGhostScale( mesh, blip );
                blip.scale.copy( mesh.scale ).multiplyScalar( ghostScale );

                const iconSprite = blip.userData.iconSprite;
                if ( iconSprite ) {
                    // Fixed screen-ish marker size; sits above the scaled ghost.
                    mesh.updateWorldMatrix( true, true );
                    this._box.setFromObject( mesh );
                    const topY = ( this._box.max.y - this._playerWorld.y ) * WORLD_SCALE;
                    iconSprite.position.set(
                        this._offset.x,
                        Math.max( this._offset.y, topY ) + 2.2,
                        this._offset.z
                    );
                    const iconSize = selected ? 3.0 : 2.4;
                    iconSprite.scale.set( iconSize, iconSize, 1 );
                    iconSprite.visible = true;
                }
            }
            else {
                const iconSize = selected ? 3.2 : 2.6;
                blip.scale.set( iconSize, iconSize, 1 );
                if ( blip.material ) {
                    blip.material.opacity = selected ? 1 : 0.92;
                    blip.material.color.setHex( colour );
                }
            }
        }

        const uuids = Object.keys( this.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            const uuid = uuids[ i ];
            if ( ! seen[ uuid ] ) {
                if ( this.selectedUuid === uuid ) {
                    this.clearSelection();
                }
                this.removeBlip( uuid );
            }
        }

        if ( this.selectedUuid && this.selectedMesh ) {
            this.syncPanel();
            const selectedBlip = this.blips[ this.selectedUuid ];
            this.syncSelectionGuide( selectedBlip );
        }
        else if ( this.selectionGuide ) {
            this.selectionGuide.visible = false;
        }

        // Contacts table refreshes on the UI timer while open.
    }

    /**
     * Drive the contacts table from l.ui.update_queue (~10 Hz) while open.
     */
    ensureContactsRefresh() {
        if ( ! l.ui || ! l.ui.update_queue ) {
            return;
        }
        const present = l.ui.update_queue.some( ( entry ) => {
            return entry && entry.callback === 'l.scenograph.overlays.sensors.refreshContactsTable';
        } );
        if ( present ) {
            this.contactsRefreshQueued = true;
            return;
        }
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.sensors.refreshContactsTable',
            data: [],
        } );
        this.contactsRefreshQueued = true;
    }

    removeContactsRefresh() {
        if ( ! this.contactsRefreshQueued || ! l.ui || ! l.ui.update_queue ) {
            this.contactsRefreshQueued = false;
            return;
        }
        l.ui.update_queue = l.ui.update_queue.filter( ( entry ) => {
            return ! entry || entry.callback !== 'l.scenograph.overlays.sensors.refreshContactsTable';
        } );
        this.contactsRefreshQueued = false;
    }

    /**
     * UI-timer hook: refresh contact distances / row selection while open.
     *
     * @method refreshContactsTable
     * @memberof Sensors
     * @global
     */
    refreshContactsTable() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            if ( sensors ) {
                sensors.removeContactsRefresh();
            }
            return;
        }
        sensors.syncContactsTable();
        if ( sensors.selectedUuid && sensors.selectedMesh ) {
            sensors.syncPanel();
        }
    }

    /**
     * Selectable contact list: Name, Type, Distance (nearest first).
     */
    syncContactsTable() {
        if ( ! this.contactsBody ) {
            return;
        }

        const rows = [];
        const uuids = Object.keys( this.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            const blip = this.blips[ uuids[ i ] ];
            const mesh = blip && blip.userData && blip.userData.mesh;
            if ( ! mesh ) {
                continue;
            }
            rows.push( {
                uuid: uuids[ i ],
                name: this.displayName( mesh ),
                typeHtml: this.formatTypeCell( mesh ),
                distance: typeof blip.userData.worldDistance === 'number'
                    ? blip.userData.worldDistance
                    : 0,
            } );
        }

        rows.sort( ( a, b ) => a.distance - b.distance );

        if ( this.contactsCount ) {
            this.contactsCount.textContent = String( rows.length );
        }

        const signature = rows.map( ( row ) => row.uuid ).join( '|' );
        if ( signature !== this._contactsSignature ) {
            this._contactsSignature = signature;
            let html = '';
            for ( let i = 0; i < rows.length; i++ ) {
                const row = rows[ i ];
                html += '<tr data-sensors-contact data-uuid="'
                    + row.uuid
                    + '" data-selected="'
                    + ( row.uuid === this.selectedUuid ? 'true' : 'false' )
                    + '"><td>'
                    + this.escapeHtml( row.name )
                    + '</td><td class="sensors_contact_type">'
                    + row.typeHtml
                    + '</td><td data-sensors-contact-distance>'
                    + this.escapeHtml( this.formatDistance( row.distance ) )
                    + '</td></tr>';
            }
            this.contactsBody.innerHTML = html;
            return;
        }

        const trs = this.contactsBody.querySelectorAll( '[data-sensors-contact]' );
        for ( let i = 0; i < rows.length && i < trs.length; i++ ) {
            const tr = trs[ i ];
            // Order can drift as distances change; rebuild when uuid order shifts.
            if ( tr.dataset.uuid !== rows[ i ].uuid ) {
                this._contactsSignature = null;
                this.syncContactsTable();
                return;
            }
            tr.dataset.selected = rows[ i ].uuid === this.selectedUuid ? 'true' : 'false';
            const distanceCell = tr.querySelector( '[data-sensors-contact-distance]' );
            if ( distanceCell ) {
                distanceCell.textContent = this.formatDistance( rows[ i ].distance );
            }
        }
    }

    escapeHtml( value ) {
        return String( value == null ? '' : value )
            .replace( /&/g, '&amp;' )
            .replace( /</g, '&lt;' )
            .replace( />/g, '&gt;' )
            .replace( /"/g, '&quot;' );
    }

    pickAt( clientX, clientY ) {
        if ( ! this.canvas ) {
            return;
        }

        const rect = this.canvas.getBoundingClientRect();
        if ( rect.width <= 0 || rect.height <= 0 ) {
            return;
        }

        this._pointer.x = ( ( clientX - rect.left ) / rect.width ) * 2 - 1;
        this._pointer.y = -( ( clientY - rect.top ) / rect.height ) * 2 + 1;
        this._raycaster.setFromCamera( this._pointer, this.camera );

        const blipMeshes = Object.keys( this.blips ).map( ( uuid ) => this.blips[ uuid ] );
        const hits = this._raycaster.intersectObjects( blipMeshes, true );
        if ( ! hits.length ) {
            this.clearSelection();
            return;
        }

        let hitObject = hits[ 0 ].object;
        while ( hitObject && ! hitObject.userData.sensorsBlip && hitObject.parent ) {
            hitObject = hitObject.parent;
        }
        this.selectBlip( hitObject );
    }

    selectBlip( blip ) {
        if ( ! blip || ! blip.userData || ! blip.userData.mesh ) {
            this.clearSelection();
            return;
        }

        this.selectedUuid = blip.userData.targetUuid;
        this.selectedMesh = blip.userData.mesh;
        this.syncPanel();
        this.syncBlips();
    }

    clearSelection() {
        this.selectedUuid = null;
        this.selectedMesh = null;
        if ( this.selectionGuide ) {
            this.selectionGuide.visible = false;
        }
        if ( this.panel ) {
            this.panel.hidden = true;
        }
        if ( this.lockButton ) {
            this.lockButton.disabled = true;
        }
        if ( this.nameElement ) {
            this.nameElement.textContent = '—';
        }
        if ( this.factionElement ) {
            this.factionElement.textContent = '—';
        }
        if ( this.distanceElement ) {
            this.distanceElement.textContent = '—';
        }
    }

    syncPanel() {
        if ( ! this.panel || ! this.selectedMesh ) {
            return;
        }

        const playerMesh = this.getPlayerMesh();
        const playerObject = playerMesh
            && playerMesh.userData
            && playerMesh.userData.object;
        const targetObject = this.selectedMesh.userData
            && this.selectedMesh.userData.object;
        let distance = 0;
        if ( playerMesh ) {
            this.selectedMesh.getWorldPosition( this._worldPos );
            playerMesh.getWorldPosition( this._playerWorld );
            if ( this.isWellMesh( this.selectedMesh ) ) {
                this._lineStart.set(
                    this._worldPos.x,
                    this.getWaterSurfaceY(),
                    this._worldPos.z
                );
                distance = this._lineStart.distanceTo( this._playerWorld );
            }
            else {
                distance = this._worldPos.distanceTo( this._playerWorld );
            }
        }

        this.panel.hidden = false;
        if ( this.nameElement ) {
            this.nameElement.textContent = this.displayName( this.selectedMesh );
        }
        if ( this.factionElement ) {
            this.factionElement.textContent = this.factionLabel( playerObject, targetObject );
        }
        if ( this.distanceElement ) {
            this.distanceElement.textContent = this.formatDistance( distance );
        }
        if ( this.lockButton ) {
            this.lockButton.disabled = false;
        }
    }

    lockSelected() {
        if ( ! this.selectedMesh ) {
            return;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( ! player || typeof player.setVisualLock !== 'function' ) {
            return;
        }

        player.setVisualLock( this.selectedMesh );
        this.close();
    }

    dispose() {
        this.close();

        window.removeEventListener( 'keydown', this._onKeyDown );
        window.removeEventListener( 'resize', this._onResize );

        if ( this.closeButton ) {
            this.closeButton.removeEventListener( 'click', this._onClose );
        }
        if ( this.lockButton ) {
            this.lockButton.removeEventListener( 'click', this._onLock );
        }
        if ( this.contactsToggle ) {
            this.contactsToggle.removeEventListener( 'click', this._onContactsToggle );
        }
        if ( this.contactsBody ) {
            this.contactsBody.removeEventListener( 'click', this._onContactsClick );
        }
        if ( this.canvas ) {
            this.canvas.removeEventListener( 'pointerdown', this._onPointerDown );
            this.canvas.removeEventListener( 'pointermove', this._onPointerMove );
            this.canvas.removeEventListener( 'pointerup', this._onPointerUp );
        }

        if ( this.controls ) {
            this.controls.dispose();
            this.controls = null;
        }

        const uuids = Object.keys( this.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            this.removeBlip( uuids[ i ] );
        }

        if ( this.playerBlip ) {
            this.playerBlip.geometry.dispose();
            this.playerBlip.material.dispose();
            this.playerBlip = null;
        }

        if ( this.viewFrustumGeom ) {
            this.viewFrustumGeom.dispose();
        }
        if ( this.viewFrustumFarGeom ) {
            this.viewFrustumFarGeom.dispose();
        }
        if ( this.viewFrustumLines && this.viewFrustumLines.material ) {
            this.viewFrustumLines.material.dispose();
        }
        if ( this.viewFrustumFarFill && this.viewFrustumFarFill.material ) {
            this.viewFrustumFarFill.material.dispose();
        }

        if ( this.selectionGroundGeom ) {
            this.selectionGroundGeom.dispose();
        }
        if ( this.selectionVerticalGeom ) {
            this.selectionVerticalGeom.dispose();
        }
        if ( this.selectionDiagonalGeom ) {
            this.selectionDiagonalGeom.dispose();
        }
        if ( this.selectionGroundLine && this.selectionGroundLine.material ) {
            this.selectionGroundLine.material.dispose();
        }
        if ( this.selectionVerticalLine && this.selectionVerticalLine.material ) {
            this.selectionVerticalLine.material.dispose();
        }
        if ( this.selectionDiagonalLine && this.selectionDiagonalLine.material ) {
            this.selectionDiagonalLine.material.dispose();
        }

        const labels = [
            this.selectionPlanarLabel,
            this.selectionVerticalLabel,
            this.selectionDirectLabel,
        ];
        for ( let i = 0; i < labels.length; i++ ) {
            const label = labels[ i ];
            if ( ! label ) {
                continue;
            }
            if ( label.userData.texture ) {
                label.userData.texture.dispose();
            }
            if ( label.material ) {
                label.material.dispose();
            }
        }

        if ( this.renderer ) {
            this.renderer.dispose();
            this.renderer = null;
        }

        if ( this.canvas && this.canvas.parentNode ) {
            this.canvas.parentNode.removeChild( this.canvas );
        }
    }

    /**
     * Animate hook.
     *
     * @method animate
     * @memberof Sensors
     * @global
     * @note All references within this method should be globally accessible.
     */
    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.syncSize();
        sensors.syncBlips();
        sensors.syncViewFrustum();
        if ( sensors.controls ) {
            sensors.controls.update();
        }
        if ( sensors.renderer ) {
            sensors.renderer.render( sensors.scene, sensors.camera );
        }
    }

}
