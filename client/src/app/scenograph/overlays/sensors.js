/***
 * @name            Sensors
 * @description     Modal 3D sensors overlay
 * @namespace       l.scenograph.overlays.sensors
 * @memberof        l.scenograph.overlays
 * @global
 */

import l from '@/helpers/l.js';
import SensorsScene from '@/scenograph/overlays/sensors/scene.js';
import SensorsChart from '@/scenograph/overlays/sensors/chart.js';
import SensorsSelectionGuide from '@/scenograph/overlays/sensors/selection_guide.js';
import SensorsDomMarkers from '@/scenograph/overlays/sensors/dom_markers.js';
import SensorsContactFormat from '@/scenograph/overlays/sensors/contact_format.js';
import SensorsContactBlips from '@/scenograph/overlays/sensors/contact_blips.js';
import SensorsSelection from '@/scenograph/overlays/sensors/selection.js';
import SensorsContactsTable from '@/scenograph/overlays/sensors/contacts_table.js';
import SensorsEvents from '@/scenograph/overlays/sensors/events.js';
import SensorsContactSource from '@/scenograph/overlays/sensors/contact_source.js';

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
        this.closeButton = this.container
            ? this.container.querySelector( '[data-action="close-sensors"]' )
            : null;

        this.open = false;
        // Scratch vectors shared by several subsystems; single-owner ones live
        // on the subsystem that uses them.
        this._lineStart = new THREE.Vector3();
        this._worldPos = new THREE.Vector3();
        this._playerWorld = new THREE.Vector3();

        this.format = new SensorsContactFormat( this );
        this.chart = new SensorsChart( this );
        this.selectionGuide = new SensorsSelectionGuide( this );
        this.domMarkers = new SensorsDomMarkers( this );
        this.contactSource = new SensorsContactSource( this );
        this.contactBlips = new SensorsContactBlips( this );
        this.selection = new SensorsSelection( this );
        this.contactsTable = new SensorsContactsTable( this );
        this.events = new SensorsEvents( this );

        this.scene = new SensorsScene( this );
        this.chart.build( this.scene.root );
        this.selectionGuide.build( this.scene.root );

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
        this.contactBlips.resetGhostLayout();
        this.contactBlips.syncBlips();
        // After blips so the player's chart position is current for the camera start pose.
        this.scene.beginOpenTransition();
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
        this.scene.endOpenTransition();
        this.scene.setControlsEnabled( false );
        // The selection keeps its uuid / mesh so reopen can restore the distance guide.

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

        this.contactBlips.removeAllBlips();
        this.domMarkers.clearDomMarkers();

        this.chart.dispose();
        this.selectionGuide.dispose();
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
