/**
 * @name            HudLayout
 * @description     Portrait / compact HUD chrome
 * @namespace       l.scenograph.overlays.hud.layout
 * @memberof        l.scenograph.overlays.hud
 */

import l from '@/helpers/l.js';

export default class HudLayout {

    hud;

    constructor( hud ) {
        this.hud = hud;
        this.hud.portraitMode = l.scenograph.cameras.player.aspect < 0.88;
        this.hud.compactMode = false;
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof HudLayout
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const hud = l.scenograph.overlays.hud;
        if ( ! hud ) {
            return;
        }

        const aspect = l.scenograph.cameras.player.aspect;
        const portrait = aspect < 0.88;
        const compact = portrait
            || window.innerHeight <= 520
            || ( aspect >= 1 && window.innerWidth <= 920 );
        const wasCompact = hud.compactMode;

        hud.portraitMode = portrait;
        hud.compactMode = compact;
        hud.container.classList.toggle( 'portrait', portrait );
        hud.container.classList.toggle( 'compact', compact );

        if ( compact && ! wasCompact ) {
            hud.afterburner.enterTrayMode();
        }
        else if ( ! compact && wasCompact ) {
            hud.afterburner.exitTrayMode();
        }

        hud.lockedTargets.syncLayout();
    }

}
