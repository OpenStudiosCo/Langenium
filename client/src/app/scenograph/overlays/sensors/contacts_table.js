/***
 * @name            SensorsContactsTable
 * @description     Sensors contacts table and collapse chrome
 * @namespace       l.scenograph.overlays.sensors.contactsTable
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';

export default class SensorsContactsTable {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
    }


    preferCollapsedContacts() {
        if ( typeof window.matchMedia !== 'function' ) {
            return false;
        }
        return window.matchMedia( '(max-width: 900px), (max-height: 700px)' ).matches;
    }


    setContactsCollapsed( collapsed ) {
        this.sensors.contactsCollapsed = !! collapsed;
        if ( this.sensors.contactsRoot ) {
            this.sensors.contactsRoot.dataset.collapsed = this.sensors.contactsCollapsed ? 'true' : 'false';
        }
        if ( this.sensors.contactsToggle ) {
            this.sensors.contactsToggle.setAttribute(
                'aria-expanded',
                this.sensors.contactsCollapsed ? 'false' : 'true'
            );
        }
    }

    /**
     * Drive the contacts table from l.ui.update_queue (~10 Hz) while open.
     */
    ensureContactsRefresh() {
        if ( ! l.ui || ! l.ui.update_queue ) {
            return;
        }
        const present = l.ui.update_queue.some( ( entry ) => {
            return entry && entry.callback === 'l.scenograph.overlays.sensors.update';
        } );
        if ( present ) {
            this.sensors.contactsRefreshQueued = true;
            return;
        }
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.sensors.update',
            data: [],
        } );
        this.sensors.contactsRefreshQueued = true;
    }


    removeContactsRefresh() {
        if ( ! this.sensors.contactsRefreshQueued || ! l.ui || ! l.ui.update_queue ) {
            this.sensors.contactsRefreshQueued = false;
            return;
        }
        l.ui.update_queue = l.ui.update_queue.filter( ( entry ) => {
            return ! entry || entry.callback !== 'l.scenograph.overlays.sensors.update';
        } );
        this.sensors.contactsRefreshQueued = false;
    }

    /**
     * Selectable contact list: Name, Type, Distance (nearest first).
     */
    syncContactsTable() {
        if ( ! this.sensors.contactsBody ) {
            return;
        }

        const playerMesh = this.sensors.format.getPlayerMesh();
        const playerObject = playerMesh
            && playerMesh.userData
            && playerMesh.userData.object;

        const rows = [];
        const uuids = Object.keys( this.sensors.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            const blip = this.sensors.blips[ uuids[ i ] ];
            const mesh = blip && blip.userData && blip.userData.mesh;
            if ( ! mesh ) {
                continue;
            }
            const object = mesh.userData && mesh.userData.object;
            const colour = this.sensors.format.contactColour( playerObject, mesh );
            const faction = this.sensors.format.factionLabel( playerObject, object );
            rows.push( {
                uuid: uuids[ i ],
                name: this.sensors.format.displayName( mesh ),
                typeHtml: this.sensors.format.formatTypeCell( mesh, colour ),
                distance: typeof blip.userData.worldDistance === 'number'
                    ? blip.userData.worldDistance
                    : 0,
                colour,
                faction,
            } );
        }

        rows.sort( ( a, b ) => a.distance - b.distance );

        if ( this.sensors.contactsCount ) {
            this.sensors.contactsCount.textContent = String( rows.length );
        }

        const signature = rows.map( ( row ) => {
            return row.uuid + ':' + row.colour + ':' + row.faction;
        } ).join( '|' );
        if ( signature !== this.sensors._contactsSignature ) {
            this.sensors._contactsSignature = signature;
            let html = '';
            for ( let i = 0; i < rows.length; i++ ) {
                const row = rows[ i ];
                const colourCss = this.sensors.domMarkers.colourCss( row.colour );
                html += '<tr data-sensors-contact data-uuid="'
                    + row.uuid
                    + '" data-faction="'
                    + this.sensors.format.escapeHtml( row.faction.toLowerCase() )
                    + '" data-selected="'
                    + ( row.uuid === this.sensors.selectedUuid ? 'true' : 'false' )
                    + '" style="--sensors-contact-colour:'
                    + colourCss
                    + '"><td>'
                    + this.sensors.format.escapeHtml( row.name )
                    + '</td><td class="sensors_contact_type">'
                    + row.typeHtml
                    + '</td><td data-sensors-contact-distance>'
                    + this.sensors.format.escapeHtml( this.sensors.format.formatDistance( row.distance ) )
                    + '</td></tr>';
            }
            this.sensors.contactsBody.innerHTML = html;
            return;
        }

        const trs = this.sensors.contactsBody.querySelectorAll( '[data-sensors-contact]' );
        for ( let i = 0; i < rows.length && i < trs.length; i++ ) {
            const tr = trs[ i ];
            // Order can drift as distances change; rebuild when uuid order shifts.
            if ( tr.dataset.uuid !== rows[ i ].uuid ) {
                this.sensors._contactsSignature = null;
                this.syncContactsTable();
                return;
            }
            tr.dataset.selected = rows[ i ].uuid === this.sensors.selectedUuid ? 'true' : 'false';
            tr.dataset.faction = rows[ i ].faction.toLowerCase();
            tr.style.setProperty(
                '--sensors-contact-colour',
                this.sensors.domMarkers.colourCss( rows[ i ].colour )
            );
            const distanceCell = tr.querySelector( '[data-sensors-contact-distance]' );
            if ( distanceCell ) {
                distanceCell.textContent = this.sensors.format.formatDistance( rows[ i ].distance );
            }
        }
    }

}
