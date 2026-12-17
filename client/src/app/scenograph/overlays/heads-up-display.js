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
import HudInstruments from '@/scenograph/overlays/heads-up-display/instruments.js';
import HudAfterburner from '@/scenograph/overlays/heads-up-display/afterburner.js';
import HudLockedTargets from '@/scenograph/overlays/heads-up-display/locked_targets.js';
import HudLayout from '@/scenograph/overlays/heads-up-display/layout.js';
import HudCombatAlerts from '@/scenograph/overlays/heads-up-display/combat_alerts.js';
import HudCountermeasures from '@/scenograph/overlays/heads-up-display/countermeasures.js';
import MissileIncoming from '@/scenograph/overlays/heads-up-display/missile_incoming.js';
import Scanners from '@/scenograph/overlays/heads-up-display/scanners.js';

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
    scanners;
    missileIncoming;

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
        this.scanners = new Scanners( this );
        this.missileIncoming = new MissileIncoming( this );

    }

    /**
     * presentCombatAlert
     * Public entry for GameLog.update.
     */
    presentCombatAlert( events, now ) {
        const hud = l.scenograph.overlays.hud;
        if ( ! hud ) {
            return;
        }
        hud.combatAlerts.present( events, now );
    }

}
