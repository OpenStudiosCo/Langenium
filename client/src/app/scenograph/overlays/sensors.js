/***
 * @name            Sensors
 * @description     Modal 3D sensors overlay
 * @namespace       l.scenograph.overlays.sensors
 * @memberof        l.scenograph.overlays
 * @global
 */

import l from '@/helpers/l.js';
import { loadMapIcons } from '@/helpers/combat.js';
import SensorsScene from '@/scenograph/overlays/sensors/scene.js';
import SensorsChart from '@/scenograph/overlays/sensors/chart.js';
import SensorsSelectionGuide from '@/scenograph/overlays/sensors/selection_guide.js';
import SensorsDomMarkers from '@/scenograph/overlays/sensors/dom_markers.js';
import SensorsContactFormat from '@/scenograph/overlays/sensors/contact_format.js';
import SensorsBlips from '@/scenograph/overlays/sensors/blips.js';
import SensorsSelection from '@/scenograph/overlays/sensors/selection.js';
import SensorsContactsTable from '@/scenograph/overlays/sensors/contacts_table.js';
import SensorsEvents from '@/scenograph/overlays/sensors/events.js';
import SensorsPoiMarkers from '@/scenograph/overlays/sensors/poi_markers.js';

/**
 * Vendor libs and base class.
 */
import * as THREE from 'three';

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
        this.chart = new SensorsChart( this );
        this.rangeGuide = new SensorsSelectionGuide( this );
        this.domMarkers = new SensorsDomMarkers( this );
        this.poiMarkers = new SensorsPoiMarkers( this );
        this.contactBlips = new SensorsBlips( this );
        this.selection = new SensorsSelection( this );
        this.contactsTable = new SensorsContactsTable( this );
        this.events = new SensorsEvents( this );

        this.scene = new SensorsScene( this );
        this.chart.build( this.scene.root );
        this.rangeGuide.build( this.scene.root );

        this.events.bind();
        this.close();
    }

    /**
     * Freeze flight controls while the sensors modal is open.
     */
    blocksInput() {
        return this.open;
    }

    openOverlay() {
        if ( ! this.container ) {
            return;
        }

        this.open = true;
        this.container.hidden = false;
        this.scene.setControlsEnabled( true );
        // Compact by default on narrow / short viewports so the map stays readable.
        this.contactsTable.setContactsCollapsed( this.contactsTable.preferCollapsedContacts() );
        this.scene.syncSize();
        // Drop cached ghost layout so WORLD_SCALE changes take effect immediately.
        const blipUuids = Object.keys( this.blips );
        for ( let i = 0; i < blipUuids.length; i++ ) {
            const blipData = this.blips[ blipUuids[ i ] ].userData;
            delete blipData.sensorsGhostScale;
            delete blipData.sensorsGhostTopOffset;
        }
        this.contactBlips.syncBlips();
        this.contactsTable.syncContactsTable();
        this.selection.restoreSelectionOnOpen();
        this.scene.updateControls();
        // Project after restore + orbit settle so markers/labels land correctly.
        this.domMarkers.syncDomMarkers();
        this.scene.render();

        // Suspend flight OrbitControls while the modal owns the viewport.
        if ( l.scenograph.overlays && l.scenograph.overlays.axis_orbit ) {
            l.scenograph.overlays.axis_orbit.setControlsEnabled( false );
        }
    }


    close() {
        this.open = false;
        if ( this.container ) {
            this.container.hidden = true;
        }
        this.scene.setControlsEnabled( false );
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


    dispose() {
        this.close();
        this.events.unbind();

        const uuids = Object.keys( this.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            this.contactBlips.removeBlip( uuids[ i ] );
        }
        this.domMarkers.clearDomMarkers();

        this.chart.dispose();
        this.rangeGuide.dispose();
        this.scene.dispose();
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * Final sensors chart present — after chart, blips, and marker projection.
     *
     * @method animate
     * @memberof Sensors
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.scene.render();
    }

}
