/***
 * @name            Heads Up Display (HUD)
 * @description     Aircraft HUD container and subsystem manager
 * @namespace       l.scenograph.overlays.hud
 * @memberof        l.scenograph.overlays
 * @global
 */

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';
import { getPlayerShip } from '@/helpers/combat.js';
import HudInstruments from '@/scenograph/overlays/heads-up-display/instruments.js';
import HudAfterburner from '@/scenograph/overlays/heads-up-display/afterburner.js';
import HudLockedTargets from '@/scenograph/overlays/heads-up-display/locked_targets.js';
import HudLayout from '@/scenograph/overlays/heads-up-display/layout.js';
import HudCombatAlerts from '@/scenograph/overlays/heads-up-display/combat_alerts.js';
import HudCountermeasures from '@/scenograph/overlays/heads-up-display/countermeasures.js';

export default class HeadsUpDisplay {

    container;
    portraitMode;
    compactMode;
    instruments;
    afterburner;
    lockedTargets;
    layout;
    combatAlerts;
    countermeasures;

    constructor() {

        this.container = document.querySelector( '#game_overlay #hud' );

        // Clone the Pug shell only while flight overlays are active.
        // deactivate() clears #hud, matching the previous createElement lifecycle.
        const shell = document.querySelector( '#templates #hud_shell' );
        if ( shell ) {
            this.container.appendChild( shell.content.cloneNode( true ) );
        }

        this.instruments = new HudInstruments( this );
        this.afterburner = new HudAfterburner( this );
        this.lockedTargets = new HudLockedTargets( this );
        this.layout = new HudLayout( this );
        this.combatAlerts = new HudCombatAlerts( this );
        this.countermeasures = new HudCountermeasures( this );

    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * @method animate
     * @memberof HeadsUpDisplay
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate() {
        const hud = l.scenograph.overlays.hud;
        if ( ! hud ) {
            return;
        }

        hud.layout.update();

        const now = ( l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : Date.now();
        hud.combatAlerts.update( now );
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof HeadsUpDisplay
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const hud = l.scenograph.overlays.hud;
        if ( ! hud ) {
            return;
        }

        const ship = getPlayerShip();
        if ( ! ship ) {
            return;
        }

        hud.instruments.update( ship );
        hud.lockedTargets.update();
        hud.countermeasures.update();
    }

    /**
     * presentCombatAlert
     * Public entry for GameLog.update.
     */
    presentCombatAlert( events, now ) {
        this.combatAlerts.present( events, now );
    }

}
