/***
 * @name            SensorsEvents
 * @description     Sensors overlay DOM / canvas / window event wiring
 * @namespace       l.scenograph.overlays.sensors.events
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';

const SENSORS_KEY = 'm';

export default class SensorsEvents {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
        this._pointerDownX = 0;
        this._pointerDownY = 0;
        this._pointerMoved = false;
    }

    /**
     * [M] toggles the sensors screen wherever the map's Sensors button is
     * usable, and always closes it while open.
     */
    isSensorsKey( event ) {
        if (
            event.repeat
            || event.ctrlKey
            || event.metaKey
            || event.altKey
            || event.key.toLowerCase() !== SENSORS_KEY
        ) {
            return false;
        }

        const target = event.target;
        if ( target && target.closest && target.closest( 'input, textarea, select, [contenteditable]' ) ) {
            return false;
        }

        return this.sensors.open || this.canOpenSensors();
    }

    canOpenSensors() {
        const map = l.scenograph.overlays && l.scenograph.overlays.map;
        const button = map && map.sensorsButton;
        // Rendered only while the map is in play (not on the title screen etc.).
        if ( ! button || ! button.offsetParent ) {
            return false;
        }

        if ( l.ui && l.ui.inventory && l.ui.inventory.blocksInput() ) {
            return false;
        }

        return ! ( l.ui && l.ui.dialog && l.ui.dialog.isShowing() );
    }

    bind() {
        const sensors = this.sensors;

        this._onClose = ( event ) => {
            event.preventDefault();
            sensors.close();
        };

        this._onLock = ( event ) => {
            event.preventDefault();
            sensors.selection.lockSelected();
        };

        this._onPointerDown = ( event ) => {
            if ( ! sensors.open ) {
                return;
            }
            this._pointerDownX = event.clientX;
            this._pointerDownY = event.clientY;
            this._pointerMoved = false;
        };

        this._onPointerMove = ( event ) => {
            if ( ! sensors.open ) {
                return;
            }
            const dx = event.clientX - this._pointerDownX;
            const dy = event.clientY - this._pointerDownY;
            if ( ( dx * dx + dy * dy ) > 16 ) {
                this._pointerMoved = true;
            }
        };

        this._onPointerUp = ( event ) => {
            if ( ! sensors.open || this._pointerMoved || sensors.scene.isTransitioning() ) {
                return;
            }
            // Click without drag selects a blip; drag is left to OrbitControls.
            sensors.selection.pickAt( event.clientX, event.clientY );
        };

        this._onKeyDown = ( event ) => {
            if ( this.isSensorsKey( event ) ) {
                event.preventDefault();
                if ( sensors.open ) {
                    sensors.close();
                }
                else {
                    sensors.openOverlay();
                }
                return;
            }

            if ( ! sensors.open ) {
                return;
            }
            if ( event.key === 'Escape' ) {
                event.preventDefault();
                sensors.close();
            }
        };

        this._onResize = () => {
            sensors.scene.syncSize();
        };

        this._onContactsClick = ( event ) => {
            if ( ! sensors.open ) {
                return;
            }
            const row = event.target.closest( '[data-sensors-contact]' );
            if ( ! row || ! row.dataset.uuid ) {
                return;
            }
            event.preventDefault();
            const blip = sensors.contactBlips.getBlip( row.dataset.uuid );
            if ( blip ) {
                sensors.selection.selectBlip( blip );
            }
        };

        this._onContactsToggle = ( event ) => {
            event.preventDefault();
            sensors.contactsTable.setContactsCollapsed( ! sensors.contactsTable.contactsCollapsed );
        };

        this._onMarkerClick = ( event ) => {
            if ( ! sensors.open ) {
                return;
            }
            const marker = event.target.closest( '[data-sensors-marker]' );
            if ( ! marker || ! marker.dataset.uuid ) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const blip = sensors.contactBlips.getBlip( marker.dataset.uuid );
            if ( blip ) {
                sensors.selection.selectBlip( blip );
            }
        };

        if ( sensors.closeButton ) {
            sensors.closeButton.addEventListener( 'click', this._onClose );
        }
        if ( sensors.selection.lockButton ) {
            sensors.selection.lockButton.addEventListener( 'click', this._onLock );
        }
        if ( sensors.contactsTable.contactsToggle ) {
            sensors.contactsTable.contactsToggle.addEventListener( 'click', this._onContactsToggle );
        }
        if ( sensors.contactsTable.contactsBody ) {
            sensors.contactsTable.contactsBody.addEventListener( 'click', this._onContactsClick );
        }
        if ( sensors.domMarkers.markerRoot ) {
            sensors.domMarkers.markerRoot.addEventListener( 'click', this._onMarkerClick );
        }
        if ( sensors.scene.canvas ) {
            sensors.scene.canvas.addEventListener( 'pointerdown', this._onPointerDown );
            sensors.scene.canvas.addEventListener( 'pointermove', this._onPointerMove );
            sensors.scene.canvas.addEventListener( 'pointerup', this._onPointerUp );
        }
        window.addEventListener( 'keydown', this._onKeyDown );
        window.addEventListener( 'resize', this._onResize );
    }

    unbind() {
        const sensors = this.sensors;

        window.removeEventListener( 'keydown', this._onKeyDown );
        window.removeEventListener( 'resize', this._onResize );

        if ( sensors.closeButton ) {
            sensors.closeButton.removeEventListener( 'click', this._onClose );
        }
        if ( sensors.selection.lockButton ) {
            sensors.selection.lockButton.removeEventListener( 'click', this._onLock );
        }
        if ( sensors.contactsTable.contactsToggle ) {
            sensors.contactsTable.contactsToggle.removeEventListener( 'click', this._onContactsToggle );
        }
        if ( sensors.contactsTable.contactsBody ) {
            sensors.contactsTable.contactsBody.removeEventListener( 'click', this._onContactsClick );
        }
        if ( sensors.domMarkers.markerRoot && this._onMarkerClick ) {
            sensors.domMarkers.markerRoot.removeEventListener( 'click', this._onMarkerClick );
        }
        if ( sensors.scene.canvas ) {
            sensors.scene.canvas.removeEventListener( 'pointerdown', this._onPointerDown );
            sensors.scene.canvas.removeEventListener( 'pointermove', this._onPointerMove );
            sensors.scene.canvas.removeEventListener( 'pointerup', this._onPointerUp );
        }
    }

}
