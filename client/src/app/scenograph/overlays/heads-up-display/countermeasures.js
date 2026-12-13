/**
 * @name            HudCountermeasures
 * @description     Countermeasure charge and cooldown readout
 * @namespace       l.scenograph.overlays.hud.countermeasures
 * @memberof        l.scenograph.overlays.hud
 */

import l from '@/helpers/l.js';
import { getPlayerMesh } from '@/helpers/combat.js';

export default class HudCountermeasures {

    hud;
    element;
    chargesElement;
    cooldownElement;

    constructor( hud ) {
        this.hud = hud;
        this.element = hud.container.querySelector( '#hud-countermeasures' );
        this.chargesElement = this.element
            ? this.element.querySelector( '.cm-charges' )
            : null;
        this.cooldownElement = this.element
            ? this.element.querySelector( '.cm-cooldown' )
            : null;
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof HudCountermeasures
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const playerMesh = getPlayerMesh();
        const actor = playerMesh && playerMesh.userData && playerMesh.userData.actor;
        if ( ! this.element || ! actor || ! actor.countermeasures ) {
            return;
        }

        const now = ( l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : Date.now();
        const cm = actor.countermeasures;
        if ( this.chargesElement ) {
            this.chargesElement.textContent = String( cm.charges );
        }

        const remaining = cm.cooldownRemaining( now );
        const cooling = remaining > 0;
        this.element.classList.toggle( 'empty', cm.charges <= 0 );
        this.element.classList.toggle( 'cooling', cooling );
        if ( this.cooldownElement ) {
            if ( cooling ) {
                const ratio = Math.max( 0, Math.min( 1, remaining / cm.config.cooldownMs ) );
                this.cooldownElement.style.transform = 'scaleX(' + ratio + ')';
            }
            else {
                this.cooldownElement.style.transform = 'scaleX(0)';
            }
        }
    }

}
