/***
 * @name            SensorsDomMarkers
 * @description     Screen-space contact markers for the sensors chart
 * @namespace       l.scenograph.overlays.sensors.domMarkers
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import {
    loadMapIcons,
    objectIconName,
} from '@/helpers/combat.js';
import * as THREE from 'three';

export default class SensorsDomMarkers {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;

        this.markerRoot = sensors.container
            ? sensors.container.querySelector( '[data-sensors-markers]' )
            : null;
        this.markers = {};
        this.icons = loadMapIcons();

        // Scratch vector reused while projecting chart points to the screen.
        this._projected = new THREE.Vector3();
    }

    /**
     * Icon key matching the minimap marker for this contact.
     */
    iconNameForMesh( mesh ) {
        const objectClass = mesh && mesh.userData && mesh.userData.objectClass;
        return objectIconName( objectClass );
    }

    /**
     * CSS colour string from a Three.js hex colour.
     */
    colourCss( colour ) {
        const hex = ( colour >>> 0 ).toString( 16 ).padStart( 6, '0' );
        return '#' + hex;
    }

    /**
     * Tint minimap SVG strokes on a DOM marker (same approach as the 2D map).
     */
    tintMarkerElement( element, colour ) {
        if ( ! element ) {
            return;
        }
        const stroke = this.colourCss( colour );
        const shapes = element.querySelectorAll( 'path, rect, circle, polygon, polyline' );
        for ( let i = 0; i < shapes.length; i++ ) {
            shapes[ i ].style.stroke = stroke;
        }
    }

    /**
     * Ensure a fixed-size DOM icon tracked to a chart-space point.
     * Colour and selection chrome are applied only when they change.
     */
    ensureDomMarker( id, iconName, colour, options = {} ) {
        if ( ! this.markerRoot ) {
            return null;
        }

        const selected = !! options.selected;
        let marker = this.markers[ id ];
        if ( ! marker ) {
            const element = document.createElement( 'button' );
            element.type = 'button';
            element.className = 'sensors_marker sensors_marker-' + iconName;
            element.dataset.sensorsMarker = 'true';
            element.dataset.uuid = id;
            if ( options.isPlayer ) {
                element.classList.add( 'is-player' );
                element.tabIndex = -1;
            }
            element.innerHTML = '<span class="sensors_marker_icon">'
                + ( this.icons[ iconName ] || '' )
                + '</span>';
            this.markerRoot.appendChild( element );
            marker = {
                element,
                chartPosition: new THREE.Vector3(),
                iconName,
                colour: null,
                selected: null,
            };
            this.markers[ id ] = marker;
        }

        if ( marker.selected !== selected ) {
            marker.selected = selected;
            marker.element.classList.toggle( 'is-selected', selected );
        }
        if ( marker.colour !== colour ) {
            marker.colour = colour;
            this.tintMarkerElement( marker.element, colour );
        }
        return marker;
    }


    removeDomMarker( id ) {
        const marker = this.markers[ id ];
        if ( ! marker ) {
            return;
        }
        if ( marker.element && marker.element.parentNode ) {
            marker.element.parentNode.removeChild( marker.element );
        }
        delete this.markers[ id ];
    }


    clearDomMarkers() {
        const ids = Object.keys( this.markers );
        for ( let i = 0; i < ids.length; i++ ) {
            this.removeDomMarker( ids[ i ] );
        }
    }

    /**
     * Project a chart-space point onto the markers layer.
     * Returns false when the point is behind the camera or off-clip.
     */
    projectToMarkerLayer( chartPosition, element ) {
        if ( ! element || ! this.sensors.canvasHost ) {
            return false;
        }

        const width = this.sensors.canvasHost.clientWidth || 1;
        const height = this.sensors.canvasHost.clientHeight || 1;
        this._projected.copy( chartPosition ).project( this.sensors.scene.camera );

        // Behind the camera / outside the clip volume.
        if (
            this._projected.z < -1
            || this._projected.z > 1
            || ! Number.isFinite( this._projected.x )
            || ! Number.isFinite( this._projected.y )
        ) {
            element.hidden = true;
            return false;
        }

        const x = ( this._projected.x * 0.5 + 0.5 ) * width;
        const y = ( -this._projected.y * 0.5 + 0.5 ) * height;
        element.hidden = false;
        element.style.left = x.toFixed( 1 ) + 'px';
        element.style.top = y.toFixed( 1 ) + 'px';
        return true;
    }

    /**
     * Project chart-space points to the markers layer (fixed screen size).
     */
    syncDomMarkers() {
        if ( ! this.markerRoot || ! this.sensors.canvasHost ) {
            return;
        }

        const ids = Object.keys( this.markers );
        for ( let i = 0; i < ids.length; i++ ) {
            const marker = this.markers[ ids[ i ] ];
            this.projectToMarkerLayer( marker.chartPosition, marker.element );
        }

        this.sensors.selectionGuide.syncDistanceLabels();
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * Runs after chart orbit damping so icons stay glued while zooming.
     *
     * @method animate
     * @memberof SensorsDomMarkers
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.domMarkers.syncDomMarkers();
    }

}
