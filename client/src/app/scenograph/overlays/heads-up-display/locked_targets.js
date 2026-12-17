/**
 * @name            HudLockedTargets
 * @description     Locked hostile strip and visual-lock controls
 * @namespace       l.scenograph.overlays.hud.lockedTargets
 * @memberof        l.scenograph.overlays.hud
 */

import l from '@/helpers/l.js';
import {
    clearHullMeter,
    syncHullMeter,
} from '@/scenograph/overlays/heads-up-display/hull_integrity.js';
import {
    contactDisplayName,
    formatCombatDistance,
    getPlayerMesh,
    isHostileLockable,
} from '@/helpers/combat.js';

export default class HudLockedTargets {

    hud;
    element;
    template;
    hitPoints;

    constructor( hud ) {
        this.hud = hud;
        this.hitPoints = {};
        this.element = hud.container.querySelector( '#hud-locked-targets' );

        const lockedTargetTemplate = document.querySelector( '#templates #hud_locked_target' );
        this.template = lockedTargetTemplate
            ? lockedTargetTemplate.content.firstElementChild
            : null;

        if ( this.element ) {
            this.element.addEventListener( 'click', ( event ) => {
                this.onClick( event );
            } );
        }
    }

    /**
     * getLockedHostileTargets
     */
    getLockedHostileTargets() {
        const playerMesh = getPlayerMesh();
        const scanners = playerMesh
            && playerMesh.userData.actor
            && playerMesh.userData.actor.scanners;
        const targets = scanners && scanners.targets ? scanners.targets : [];
        const locked = [];

        for ( let i = 0; i < targets.length; i++ ) {
            const target = targets[ i ];
            if ( ! target || ! target.locked || ! target.mesh ) {
                continue;
            }
            if ( ! isHostileLockable( target.mesh, playerMesh ) ) {
                continue;
            }
            locked.push( target );
        }

        return locked;
    }

    /**
     * ensureCard
     */
    ensureCard( uuid ) {
        let card = this.element.querySelector(
            '.hud-locked-target[data-uuid="' + uuid + '"]'
        );
        if ( card ) {
            return card;
        }
        if ( ! this.template ) {
            return null;
        }

        card = this.template.cloneNode( true );
        card.dataset.uuid = uuid;
        this.element.appendChild( card );
        return card;
    }

    /**
     * onClick
     * Combat-strip Lock on → camera visual lock (not the weapons-system target).
     */
    onClick( event ) {
        const button = event.target.closest( '[data-action="visual-lock"]' );
        if ( ! button ) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        const card = button.closest( '.hud-locked-target' );
        const uuid = card && card.dataset.uuid;
        if ( ! uuid ) {
            return;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( ! player || typeof player.setVisualLock !== 'function' ) {
            return;
        }

        if (
            player.visualLockTarget
            && player.visualLockTarget.uuid === uuid
        ) {
            player.clearVisualLock();
            return;
        }

        const locked = this.getLockedHostileTargets();
        for ( let i = 0; i < locked.length; i++ ) {
            if ( locked[ i ].mesh && locked[ i ].mesh.uuid === uuid ) {
                player.setVisualLock( locked[ i ].mesh );
                return;
            }
        }
    }

    /**
     * syncLayout
     * Compact: park the strip below map / capacitor / Recentre.
     */
    syncLayout() {
        const strip = this.element;
        const hud = this.hud;
        if ( ! strip ) {
            return;
        }

        if ( ! hud.compactMode ) {
            strip.style.top = '';
            strip.style.left = '';
            strip.style.right = '';
            strip.style.transform = '';
            strip.style.maxWidth = '';
            strip.style.zIndex = '';
            return;
        }

        const hudRect = hud.container.getBoundingClientRect();
        let clearBottom = 0;
        const capacitorElement = hud.instruments.capacitorElement;

        const pushBottom = ( element ) => {
            if ( ! element ) {
                return;
            }
            const style = window.getComputedStyle( element );
            if ( style.display === 'none' || style.visibility === 'hidden' ) {
                return;
            }
            const rect = element.getBoundingClientRect();
            if ( rect.height <= 0 || rect.width <= 0 ) {
                return;
            }
            clearBottom = Math.max( clearBottom, rect.bottom - hudRect.top );
        };

        pushBottom( capacitorElement );
        pushBottom( document.querySelector( '#game_overlay #map' ) );
        pushBottom( document.querySelector( '#game_overlay #axis_orbit' ) );

        if ( clearBottom < 48 ) {
            clearBottom = hud.portraitMode ? 180 : 140;
        }

        let rightInset = 12;
        if ( capacitorElement ) {
            const capStyle = window.getComputedStyle( capacitorElement );
            if ( capStyle.display !== 'none' && capStyle.visibility !== 'hidden' ) {
                const capRect = capacitorElement.getBoundingClientRect();
                if ( capRect.width > 0 ) {
                    rightInset = Math.max( 0, hudRect.right - capRect.right );
                }
            }
        }

        strip.style.top = Math.ceil( clearBottom + 10 ) + 'px';
        strip.style.left = 'auto';
        strip.style.right = Math.round( rightInset ) + 'px';
        strip.style.transform = 'none';
        strip.style.maxWidth = 'min(20rem, calc(100dvw - 1.5rem))';
        strip.style.zIndex = '6';
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof HudLockedTargets
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const lockedTargets = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.lockedTargets;
        if ( ! lockedTargets || ! lockedTargets.element ) {
            return;
        }

        const scanners = l.scenograph.overlays.hud.scanners;
        const locked = lockedTargets.getLockedHostileTargets();
        const seen = {};
        const player = l.scenograph.actors && l.scenograph.actors.player;
        const visualLockUuid = player && player.visualLockTarget
            ? player.visualLockTarget.uuid
            : null;

        for ( let i = 0; i < locked.length; i++ ) {
            const target = locked[ i ];
            const uuid = target.mesh.uuid;
            seen[ uuid ] = true;
            const card = lockedTargets.ensureCard( uuid );
            if ( ! card ) {
                continue;
            }

            const object = target.mesh.userData.object;
            const nameElement = card.querySelector( '.name' );
            const distanceElement = card.querySelector( '.distance' );
            const lockButton = card.querySelector( '[data-action="visual-lock"]' );
            const meter = card.querySelector( '.hull-meter' );

            if ( nameElement ) {
                nameElement.textContent = contactDisplayName( target.mesh );
            }

            // Measured once per frame by Scanners.animate; look it up here.
            const reading = scanners && scanners.readings[ uuid ];
            if ( distanceElement && reading && reading.distance !== null ) {
                const distanceText = formatCombatDistance( reading.distance );
                if ( distanceElement.textContent !== distanceText ) {
                    distanceElement.textContent = distanceText;
                }
            }

            if ( lockButton ) {
                const isActive = visualLockUuid === uuid;
                lockButton.classList.toggle( 'is-active', isActive );
                lockButton.setAttribute( 'aria-pressed', isActive ? 'true' : 'false' );
                lockButton.setAttribute(
                    'aria-label',
                    isActive ? 'Release visual lock' : 'Lock camera on target'
                );
            }

            const previous = lockedTargets.hitPoints[ uuid ];
            lockedTargets.hitPoints[ uuid ] = syncHullMeter( meter, object, previous );
        }

        const stale = lockedTargets.element.querySelectorAll( '.hud-locked-target' );
        for ( let i = 0; i < stale.length; i++ ) {
            const card = stale[ i ];
            const uuid = card.dataset.uuid;
            if ( seen[ uuid ] ) {
                continue;
            }
            clearHullMeter( card.querySelector( '.hull-meter' ) );
            delete lockedTargets.hitPoints[ uuid ];
            card.remove();
        }

        lockedTargets.element.hidden = locked.length === 0;
        lockedTargets.syncLayout();
    }

}
