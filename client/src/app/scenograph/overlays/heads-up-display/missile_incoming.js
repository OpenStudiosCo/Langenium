/***
 * @name            MissileIncoming
 * @description     Screen-space squares for inbound hostile missiles.
 * @namespace       l.scenograph.overlays.hud.missileIncoming
 * @memberof        l.scenograph.overlays.hud
 * @global
 */

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';
import { getPlayerMesh } from '@/helpers/combat.js';
import { isHostileMissile, missilesTargetingCached } from '#/game/src/combat/threats';

export default class MissileIncoming {

    constructor( hud ) {
        this.hud = hud;
        this.container = hud.container.querySelector( '#hud-missile-incoming' );
        this.item_template = document.getElementById( 'hud_missile_incoming' ).innerHTML;
        this.markers = {};
        this.offset = 10;
    }

    ensureMarker( uuid ) {
        let marker = this.markers[ uuid ];
        if ( marker ) {
            return marker;
        }

        const wrapper = document.createElement( 'div' );
        wrapper.innerHTML = this.item_template;
        marker = wrapper.firstChild;
        this.container.appendChild( marker );
        this.markers[ uuid ] = marker;
        return marker;
    }

    removeMarker( uuid ) {
        const marker = this.markers[ uuid ];
        if ( ! marker ) {
            return;
        }
        if ( marker.parentNode ) {
            marker.parentNode.removeChild( marker );
        }
        delete this.markers[ uuid ];
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * @method animate
     * @memberof MissileIncoming
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate( delta ) {
        const incoming = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.missileIncoming;
        if ( ! incoming ) {
            return;
        }

        const playerMesh = getPlayerMesh();
        const active = l.scenograph.objects
            && l.scenograph.objects.projectiles
            && l.scenograph.objects.projectiles.missile
            && l.scenograph.objects.projectiles.missile.active
            ? l.scenograph.objects.projectiles.missile.active
            : [];
        const now = ( l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : -1;
        const inbound = missilesTargetingCached( playerMesh, active, now );
        const seen = {};
        const scanners = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.scanners;
        // Reuse the frustum scanners built this frame (scanners.animate runs first).
        const frustum = scanners && scanners.getFrameFrustum
            ? scanners.getFrameFrustum()
            : null;

        let i = 0;
        for ( i = 0; i < inbound.length; i++ ) {
            const missile = inbound[ i ];
            if ( ! missile || ! missile.uuid ) {
                continue;
            }
            if ( ! isHostileMissile( missile, playerMesh ) ) {
                continue;
            }
            seen[ missile.uuid ] = true;

            const marker = incoming.ensureMarker( missile.uuid );
            let x = incoming.offset;
            let y = incoming.offset;
            if (
                frustum
                && scanners
                && typeof scanners.getScreenCoordinates === 'function'
            ) {
                [ x, y ] = scanners.getScreenCoordinates( missile, frustum );
            }

            // Pulse faster as the threat closes.
            let rangeClass = 'far';
            if ( playerMesh ) {
                const distance = missile.position.distanceTo( playerMesh.position );
                if ( distance < 200 ) {
                    rangeClass = 'close';
                }
                else if ( distance < 600 ) {
                    rangeClass = 'near';
                }
            }

            if ( marker.dataset.range !== rangeClass ) {
                marker.classList.remove( 'far', 'near', 'close' );
                marker.classList.add( rangeClass );
                marker.dataset.range = rangeClass;
            }
            marker.style.display = 'block';
            marker.style.left = `${ x - 12 }px`;
            marker.style.top = `${ y - 12 }px`;
        }

        const uuids = Object.keys( incoming.markers );
        for ( i = 0; i < uuids.length; i++ ) {
            const uuid = uuids[ i ];
            if ( ! seen[ uuid ] ) {
                incoming.removeMarker( uuid );
            }
        }
    }

}
