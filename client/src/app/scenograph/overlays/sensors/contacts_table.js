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

        const container = sensors.container;
        this.contactsRoot = container
            ? container.querySelector( '[data-sensors-contacts]' )
            : null;
        this.contactsBody = container
            ? container.querySelector( '[data-sensors-contacts-body]' )
            : null;
        this.contactsCount = container
            ? container.querySelector( '[data-sensors-contacts-count]' )
            : null;
        this.contactsToggle = container
            ? container.querySelector( '[data-action="toggle-sensors-contacts"]' )
            : null;
        this.contactsCollapsed = false;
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
     * Selectable contact list: Name, Type, Distance (nearest first).
     */
    syncContactsTable() {
        if ( ! this.contactsBody ) {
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

        if ( this.contactsCount ) {
            this.contactsCount.textContent = String( rows.length );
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
            this.contactsBody.innerHTML = html;
            return;
        }

        const trs = this.contactsBody.querySelectorAll( '[data-sensors-contact]' );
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

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof SensorsContactsTable
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.contactsTable.syncContactsTable();
    }

}
