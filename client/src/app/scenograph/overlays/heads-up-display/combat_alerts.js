/**
 * @name            HudCombatAlerts
 * @description     Centre combat alert: inbound and timed event messages
 * @namespace       l.scenograph.overlays.hud.combatAlerts
 * @memberof        l.scenograph.overlays.hud
 */

import l from '@/helpers/l.js';
import { getPlayerMesh } from '@/helpers/combat.js';
import { missilesTargetingCached } from '#/game/src/combat/threats';
import { combatantDisplayName } from '#/game/src/objects/naming';

export default class HudCombatAlerts {

    hud;
    element;
    message;
    until;
    priority;
    inbound;
    _lastCombatDebugAt;

    constructor( hud ) {
        this.hud = hud;
        this.element = hud.container.querySelector( '#hud-combat-alert' );
        this.message = null;
        this.until = 0;
        this.priority = 0;
        this.inbound = false;
        this._lastCombatDebugAt = 0;
    }

    /**
     * show
     * Priorities: diverted(3) > intercepted(2) > deployed(1). Inbound always wins while active.
     */
    show( message, priority, durationMs, now ) {
        if ( now < this.until && priority < this.priority ) {
            return;
        }
        this.message = message;
        this.until = now + durationMs;
        this.priority = priority;
        this.render( now );
    }

    /**
     * render
     * Inbound takes the slot; otherwise the timed event message.
     */
    render( now ) {
        const el = this.element;
        if ( ! el ) {
            return;
        }

        if ( this.inbound ) {
            el.hidden = false;
            el.textContent = 'MISSILE INBOUND';
            el.dataset.kind = 'inbound';
            el.classList.add( 'inbound' );
            el.setAttribute( 'aria-live', 'assertive' );
            return;
        }

        el.classList.remove( 'inbound' );
        el.setAttribute( 'aria-live', 'polite' );

        if ( this.message && now < this.until ) {
            el.hidden = false;
            el.textContent = this.message;
            el.dataset.kind = this.message;
            return;
        }

        this.message = null;
        this.priority = 0;
        el.hidden = true;
    }

    /**
     * isLocalPlayerCombatName
     */
    isLocalPlayerCombatName( name ) {
        if ( ! name ) {
            return false;
        }
        return combatantDisplayName( getPlayerMesh() ) === String( name );
    }

    /**
     * eventConcernsLocalPlayer
     * Alert filter only — the game log records every event upstream.
     */
    eventConcernsLocalPlayer( event ) {
        const payload = event && event.payload ? event.payload : {};
        if ( event.type === 'countermeasure_deployed' ) {
            return this.isLocalPlayerCombatName( payload.ownerName );
        }
        if ( event.type === 'missile_diverted' || event.type === 'decoy_intercepted' ) {
            return this.isLocalPlayerCombatName( payload.attackerName )
                || this.isLocalPlayerCombatName( payload.defenderName );
        }
        return false;
    }

    /**
     * present
     * Timed alerts from a batch already synced into the log.
     */
    present( events, now ) {
        const batch = events || [];

        for ( let i = 0; i < batch.length; i++ ) {
            const event = batch[ i ];
            if ( ! this.eventConcernsLocalPlayer( event ) ) {
                continue;
            }
            if ( event.type === 'missile_diverted' ) {
                this.show( 'MISSILE DIVERTED', 3, 1800, now );
            }
            else if ( event.type === 'decoy_intercepted' ) {
                this.show( 'DECOY HIT', 2, 1400, now );
            }
            else if ( event.type === 'countermeasure_deployed' ) {
                const diverted = event.payload && event.payload.diverted
                    ? Number( event.payload.diverted )
                    : 0;
                // Only announce deploy when nothing was diverted — otherwise DIVERTED wins.
                if ( diverted <= 0 ) {
                    this.show( 'COUNTERMEASURE DEPLOYED', 1, 1200, now );
                }
            }
        }

        this.render( now );
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof HudCombatAlerts
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const alerts = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.combatAlerts;
        if ( ! alerts ) {
            return;
        }

        const now = ( l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : Date.now();
        const playerMesh = getPlayerMesh();
        const active = ( l.scenograph.objects
            && l.scenograph.objects.projectiles
            && l.scenograph.objects.projectiles.missile
            && l.scenograph.objects.projectiles.missile.active )
            ? l.scenograph.objects.projectiles.missile.active
            : [];
        const inbound = missilesTargetingCached( playerMesh, active, now );
        alerts.inbound = inbound.length > 0;
        alerts.render( now );

        if (
            l.config
            && l.config.settings
            && l.config.settings.debugCombat
            && inbound.length > 0
        ) {
            const sample = inbound[ 0 ].userData.object;
            if ( sample && ( ! alerts._lastCombatDebugAt || now - alerts._lastCombatDebugAt > 500 ) ) {
                alerts._lastCombatDebugAt = now;
                const seek = sample.getSeekPosition && sample.getSeekPosition();
                console.debug( '[combat]', {
                    inbound: inbound.length,
                    divertedAt: sample.divertedAt || 0,
                    reacquiredAt: sample.reacquiredAt || 0,
                    decoy: sample.decoy ? sample.decoy.id : null,
                    seekMesh: sample.getSeekMesh ? sample.getSeekMesh() : null,
                    seek: seek,
                    speed: sample.speed,
                    rangeToSeek: seek ? Math.hypot(
                        seek.x - sample.position.x,
                        seek.y - sample.position.y,
                        seek.z - sample.position.z
                    ) : null,
                } );
            }
        }
    }

}
