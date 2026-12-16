/***
 * @name            SensorsContactFormat
 * @description     Contact naming, faction, and distance formatting
 * @namespace       l.scenograph.overlays.sensors.format
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import {
    contactDisplayName,
    factionColour,
    factionRelativeTo,
    formatCombatDistance,
    getPlayerMesh,
    getWaterSurfaceY,
} from '@/helpers/combat.js';

export default class SensorsContactFormat {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
    }


    getPlayerMesh() {
        return getPlayerMesh();
    }


    getWaterSurfaceY() {
        return getWaterSurfaceY();
    }


    factionLabel( playerObject, targetObject ) {
        return factionRelativeTo( playerObject, targetObject );
    }


    blipColour( playerObject, targetObject ) {
        return factionColour( playerObject, targetObject );
    }

    /**
     * Standing colour for a contact mesh (shared by chart icons and the table).
     */
    contactColour( playerObject, mesh ) {
        const object = mesh && mesh.userData && mesh.userData.object;
        return this.blipColour( playerObject, object );
    }


    formatDistance( meters ) {
        return formatCombatDistance( meters );
    }


    displayName( mesh ) {
        return contactDisplayName( mesh );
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
     * Icon stroke matches chart hostility colour.
     */
    formatTypeCell( mesh, colour ) {
        const typeName = this.displayType( mesh );
        const iconName = this.sensors.domMarkers.iconNameForMesh( mesh );
        const stroke = this.sensors.domMarkers.colourCss( colour );
        const iconSvg = String( this.sensors.domMarkers.icons[ iconName ] || '' )
            .replace( /stroke:\s*#00FF00/gi, 'stroke:' + stroke );
        return '<span class="sensors_type_icon sensors_type_icon-'
            + this.escapeHtml( iconName )
            + '" aria-hidden="true">'
            + iconSvg
            + '</span>  '
            + this.escapeHtml( typeName );
    }


    escapeHtml( value ) {
        return String( value == null ? '' : value )
            .replace( /&/g, '&amp;' )
            .replace( /</g, '&lt;' )
            .replace( />/g, '&gt;' )
            .replace( /"/g, '&quot;' );
    }

}
