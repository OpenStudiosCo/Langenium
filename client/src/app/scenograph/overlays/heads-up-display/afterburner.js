/**
 * @name            HudAfterburner
 * @description     Afterburner tray, auto switch and threshold dial
 * @namespace       l.scenograph.overlays.hud.afterburner
 * @memberof        l.scenograph.overlays.hud
 */

import l from '@/helpers/l.js';
import { getPlayerShip } from '@/helpers/combat.js';
import { CAPACITOR_SEGMENTS } from '@/scenograph/overlays/heads-up-display/constants.js';

export default class HudAfterburner {

    hud;
    controls;
    footer;
    lamp;
    autoSwitch;
    thresholdDial;
    thresholdDialNeedle;
    thresholdDialValue;
    trayOpen;

    constructor( hud ) {
        this.hud = hud;
        this.trayOpen = false;

        const panel = hud.container.querySelector( '#hud-capacitor-panel' );
        this.controls = panel.querySelector( '.afterburner-controls' );
        this.footer = this.controls.querySelector( '.afterburner-footer' );
        this.lamp = this.controls.querySelector( '.afterburner-lamp' );
        this.autoSwitch = this.controls.querySelector( '.auto-switch' );
        this.thresholdDial = this.controls.querySelector( '.threshold-dial' );
        this.thresholdDialNeedle = this.thresholdDial.querySelector( '.needle' );
        this.thresholdDialValue = this.thresholdDial.querySelector( '.dial-value' );

        this.bindControls();
        this.bindTray();
    }

    /**
     * enterTrayMode
     */
    enterTrayMode() {
        this.controls.classList.add( 'tray' );
        this.setTrayOpen( false );
    }

    /**
     * exitTrayMode
     */
    exitTrayMode() {
        this.controls.classList.remove( 'tray', 'collapsed', 'expanded' );
        this.trayOpen = false;
        this.controls.setAttribute( 'aria-expanded', 'true' );
    }

    /**
     * setTrayOpen
     */
    setTrayOpen( open ) {
        this.trayOpen = !! open;
        this.controls.classList.toggle( 'expanded', this.trayOpen );
        this.controls.classList.toggle( 'collapsed', ! this.trayOpen );
        this.controls.setAttribute( 'aria-expanded', this.trayOpen ? 'true' : 'false' );
    }

    /**
     * bindTray
     * Compact: tray collapses to lamp + label; slide/tap opens controls.
     */
    bindTray() {
        const afterburner = this;
        const hud = this.hud;
        let startX = 0;
        let startY = 0;
        let tracking = false;

        function toggleTray() {
            if ( ! hud.compactMode ) {
                return;
            }
            afterburner.setTrayOpen( ! afterburner.trayOpen );
        }

        function onFooterPointerDown( event ) {
            if ( ! hud.compactMode ) {
                return;
            }
            tracking = true;
            startX = event.clientX;
            startY = event.clientY;
            if ( afterburner.footer.setPointerCapture && event.pointerId !== undefined ) {
                afterburner.footer.setPointerCapture( event.pointerId );
            }
            event.preventDefault();
        }

        function onFooterPointerUp( event ) {
            if ( ! tracking ) {
                return;
            }
            tracking = false;
            const dx = event.clientX - startX;
            const dy = event.clientY - startY;
            // Portrait: tray slides in from the left. Wide: tray slides up from bottom.
            if ( hud.portraitMode ) {
                if ( dx > 24 ) {
                    afterburner.setTrayOpen( true );
                }
                else if ( dx < -24 ) {
                    afterburner.setTrayOpen( false );
                }
                else {
                    toggleTray();
                }
            }
            else if ( dy < -24 ) {
                afterburner.setTrayOpen( true );
            }
            else if ( dy > 24 ) {
                afterburner.setTrayOpen( false );
            }
            else {
                toggleTray();
            }
            event.preventDefault();
        }

        this.footer.addEventListener( 'pointerdown', onFooterPointerDown );
        this.footer.addEventListener( 'pointerup', onFooterPointerUp );
        this.footer.addEventListener( 'pointercancel', function () {
            tracking = false;
        } );
        this.footer.addEventListener( 'keydown', function ( event ) {
            if ( event.key === 'Enter' || event.key === ' ' ) {
                toggleTray();
                event.preventDefault();
            }
        } );

        document.addEventListener( 'pointerdown', function ( event ) {
            if ( ! hud.compactMode || ! afterburner.trayOpen ) {
                return;
            }
            if ( afterburner.controls.contains( event.target ) ) {
                return;
            }
            afterburner.setTrayOpen( false );
        }, true );
    }

    /**
     * bindControls
     */
    bindControls() {
        const afterburner = this;

        this.autoSwitch.addEventListener( 'click', function () {
            const ship = getPlayerShip();
            if ( ! ship ) {
                return;
            }
            ship.autoAfterburner = ! ship.autoAfterburner;
            l.scenograph.overlays.hud.afterburner.update();
        } );

        let dragging = false;

        function applyDialFromEvent( event ) {
            const ship = getPlayerShip();
            if ( ! ship || ! ship.autoAfterburner ) {
                return;
            }
            let point = event.touches && event.touches[ 0 ] ? event.touches[ 0 ] : event;
            if ( point.clientX === undefined && event.changedTouches && event.changedTouches[ 0 ] ) {
                point = event.changedTouches[ 0 ];
            }
            afterburner.setThresholdFromPointer( ship, point.clientX, point.clientY );
        }

        function onPointerDown( event ) {
            const ship = getPlayerShip();
            if ( ! ship || ! ship.autoAfterburner ) {
                return;
            }
            dragging = true;
            afterburner.thresholdDial.classList.add( 'active' );
            if ( afterburner.thresholdDial.setPointerCapture && event.pointerId !== undefined ) {
                afterburner.thresholdDial.setPointerCapture( event.pointerId );
            }
            applyDialFromEvent( event );
            event.preventDefault();
        }

        function onPointerMove( event ) {
            if ( ! dragging ) {
                return;
            }
            applyDialFromEvent( event );
            event.preventDefault();
        }

        function onPointerUp( event ) {
            if ( ! dragging ) {
                return;
            }
            dragging = false;
            afterburner.thresholdDial.classList.remove( 'active' );
            if ( afterburner.thresholdDial.releasePointerCapture && event.pointerId !== undefined ) {
                try {
                    afterburner.thresholdDial.releasePointerCapture( event.pointerId );
                }
                catch ( e ) {}
            }
            event.preventDefault();
        }

        this.thresholdDial.addEventListener( 'pointerdown', onPointerDown );
        this.thresholdDial.addEventListener( 'pointermove', onPointerMove );
        this.thresholdDial.addEventListener( 'pointerup', onPointerUp );
        this.thresholdDial.addEventListener( 'pointercancel', onPointerUp );

        this.thresholdDial.addEventListener( 'keydown', function ( event ) {
            const ship = getPlayerShip();
            if ( ! ship || ! ship.autoAfterburner ) {
                return;
            }
            const step = 1 / CAPACITOR_SEGMENTS;
            if ( event.key === 'ArrowRight' || event.key === 'ArrowUp' ) {
                ship.afterburnerThreshold = Math.min( 1, ship.afterburnerThreshold + step );
                l.scenograph.overlays.hud.afterburner.update();
                event.preventDefault();
            }
            else if ( event.key === 'ArrowLeft' || event.key === 'ArrowDown' ) {
                ship.afterburnerThreshold = Math.max( 0, ship.afterburnerThreshold - step );
                l.scenograph.overlays.hud.afterburner.update();
                event.preventDefault();
            }
        } );
    }

    /**
     * setThresholdFromPointer
     * Map pointer position around the dial to a 0..1 threshold (snapped to segments).
     */
    setThresholdFromPointer( ship, clientX, clientY ) {
        const rect = this.thresholdDial.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        // 0 = up, increasing clockwise; usable sweep is -135deg .. +135deg.
        const angle = Math.atan2( clientX - cx, cy - clientY );
        const start = -Math.PI * 0.75;
        const end = Math.PI * 0.75;
        let t = ( angle - start ) / ( end - start );
        t = Math.max( 0, Math.min( 1, t ) );
        t = Math.round( t * CAPACITOR_SEGMENTS ) / CAPACITOR_SEGMENTS;
        ship.afterburnerThreshold = t;
        l.scenograph.overlays.hud.afterburner.update();
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof HudAfterburner
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const hud = l.scenograph.overlays.hud;
        const afterburner = hud && hud.afterburner;
        if ( ! afterburner ) {
            return;
        }

        const ship = getPlayerShip();
        if ( ! ship ) {
            return;
        }

        const auto = !! ship.autoAfterburner;
        const threshold = Math.max( 0, Math.min( 1, ship.afterburnerThreshold ) );
        const pct = Math.round( threshold * 100 );
        // Needle: -135deg (0%) → +135deg (100%).
        const needleDeg = -135 + threshold * 270;
        const afterburning = Math.abs( ship.airSpeed ) > ship.cruiseForward;
        const capacitor = hud.instruments.capacitorElement;
        const caret = hud.instruments.capacitorCaret;

        afterburner.lamp.classList.toggle( 'on', afterburning );
        afterburner.controls.classList.toggle( 'auto-on', auto );
        afterburner.autoSwitch.classList.toggle( 'on', auto );
        afterburner.autoSwitch.setAttribute( 'aria-pressed', auto ? 'true' : 'false' );
        afterburner.thresholdDial.classList.toggle( 'disabled', ! auto );
        afterburner.thresholdDial.setAttribute( 'aria-valuenow', String( pct ) );
        afterburner.thresholdDialNeedle.style.transform = 'translateX(-50%) rotate(' + needleDeg + 'deg)';
        afterburner.thresholdDialValue.textContent = pct + '%';

        caret.style.left = ( threshold * 100 ) + '%';
        caret.style.display = auto ? 'block' : 'none';
        capacitor.classList.toggle( 'auto-off', ! auto );
    }

}
