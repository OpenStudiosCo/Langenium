/***
 * @name            Sensors
 * @description     Modal 3D sensors overlay
 * @namespace       l.scenograph.overlays.sensors
 * @memberof        l.scenograph.overlays
 * @global
 */

import l from '@/helpers/l.js';
import { loadMapIcons } from '@/helpers/combat.js';
import SensorsChartScene from '@/scenograph/overlays/sensors/chart_scene.js';
import SensorsSelectionGuide from '@/scenograph/overlays/sensors/selection_guide.js';
import SensorsDomMarkers from '@/scenograph/overlays/sensors/dom_markers.js';
import SensorsContactFormat from '@/scenograph/overlays/sensors/contact_format.js';
import SensorsBlips from '@/scenograph/overlays/sensors/blips.js';
import SensorsSelection from '@/scenograph/overlays/sensors/selection.js';
import SensorsContactsTable from '@/scenograph/overlays/sensors/contacts_table.js';

/**
 * Vendor libs and base class.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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
        this.markers = {};
        this.icons = loadMapIcons();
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
        this._projected = new THREE.Vector3();

        this.markerRoot = this.container
            ? this.container.querySelector( '[data-sensors-markers]' )
            : null;

        this.format = new SensorsContactFormat( this );
        this.chart = new SensorsChartScene( this );
        this.rangeGuide = new SensorsSelectionGuide( this );
        this.domMarkers = new SensorsDomMarkers( this );
        this.contactBlips = new SensorsBlips( this );
        this.selection = new SensorsSelection( this );
        this.contactsTable = new SensorsContactsTable( this );

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera( 50, 1, 0.1, 4000 );
        this.camera.up.set( 0, 1, 0 );
        this.camera.position.set( 0, 42, 72 );
        this.camera.lookAt( 0, 0, 0 );

        this.blipRoot = new THREE.Group();
        this.scene.add( this.blipRoot );
        this.scene.add( this.chart.buildGrid() );
        this.scene.add( this.chart.buildPlayerBlip() );
        this.scene.add( this.chart.buildViewFrustum() );
        this.scene.add( this.rangeGuide.buildSelectionGuide() );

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
        // Zoom out far enough to read the full disc and contacts just beyond the ring.
        this.controls.maxDistance = 320;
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


    bindEvents() {
        this._onClose = ( event ) => {
            event.preventDefault();
            this.close();
        };

        this._onLock = ( event ) => {
            event.preventDefault();
            this.selection.lockSelected();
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
            this.selection.pickAt( event.clientX, event.clientY );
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
            this.chart.syncSize();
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
                this.selection.selectBlip( blip );
            }
        };

        this._onContactsToggle = ( event ) => {
            event.preventDefault();
            this.contactsTable.setContactsCollapsed( ! this.contactsCollapsed );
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
        this._onMarkerClick = ( event ) => {
            if ( ! this.open ) {
                return;
            }
            const marker = event.target.closest( '[data-sensors-marker]' );
            if ( ! marker || ! marker.dataset.uuid ) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const blip = this.blips[ marker.dataset.uuid ];
            if ( blip ) {
                this.selection.selectBlip( blip );
            }
        };
        if ( this.markerRoot ) {
            this.markerRoot.addEventListener( 'click', this._onMarkerClick );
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
        this.contactsTable.setContactsCollapsed( this.contactsTable.preferCollapsedContacts() );
        this.chart.syncSize();
        // Drop cached ghost scales so WORLD_SCALE changes take effect immediately.
        const blipUuids = Object.keys( this.blips );
        for ( let i = 0; i < blipUuids.length; i++ ) {
            delete this.blips[ blipUuids[ i ] ].userData.sensorsGhostScale;
        }
        this.contactBlips.syncBlips();
        this.domMarkers.syncDomMarkers();
        this.contactsTable.syncContactsTable();
        this.contactsTable.ensureContactsRefresh();
        this.selection.restoreSelectionOnOpen();
        this.controls.update();
        this.renderer.render( this.scene, this.camera );

        // Suspend flight OrbitControls while the modal owns the viewport.
        if ( l.scenograph.overlays && l.scenograph.overlays.axis_orbit ) {
            l.scenograph.overlays.axis_orbit.setControlsEnabled( false );
        }
    }


    close() {
        this.open = false;
        this.contactsTable.removeContactsRefresh();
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

    update() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            if ( sensors ) {
                sensors.contactsTable.removeContactsRefresh();
            }
            return;
        }
        sensors.contactsTable.syncContactsTable();
        if ( sensors.selectedUuid && sensors.selectedMesh ) {
            sensors.selection.syncPanel();
        }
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
        if ( this.markerRoot && this._onMarkerClick ) {
            this.markerRoot.removeEventListener( 'click', this._onMarkerClick );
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
            this.contactBlips.removeBlip( uuids[ i ] );
        }
        this.domMarkers.clearDomMarkers();

        if ( this.playerBlip ) {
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
            if ( ! label || ! label.element ) {
                continue;
            }
            if ( label.element.parentNode ) {
                label.element.parentNode.removeChild( label.element );
            }
        }
        this.selectionPlanarLabel = null;
        this.selectionVerticalLabel = null;
        this.selectionDirectLabel = null;

        if ( this.renderer ) {
            this.renderer.dispose();
            this.renderer = null;
        }

        if ( this.canvas && this.canvas.parentNode ) {
            this.canvas.parentNode.removeChild( this.canvas );
        }
    }

    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.chart.syncSize();
        sensors.contactBlips.syncBlips();
        sensors.chart.syncViewFrustum();
        if ( sensors.controls ) {
            sensors.controls.update();
        }
        // Project after orbit damping so icons stay glued while zooming.
        sensors.domMarkers.syncDomMarkers();
        if ( sensors.renderer ) {
            sensors.renderer.render( sensors.scene, sensors.camera );
        }
    }

}
