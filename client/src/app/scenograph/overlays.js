/**
 * @name            Overlays
 * @description     Provides 2D overlays to the 3D environment.
 * @namespace       l.scenograph.overlays
 * @memberof        l.scenograph
 * @global
 */

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';
import AxisOrbit from '@/scenograph/overlays/axis_orbit.js';
import HeadsUpDisplay from '@/scenograph/overlays/heads-up-display.js';
import Map from '@/scenograph/overlays/map.js';
import MissileWarnings from '@/scenograph/overlays/missile_warnings.js';
import Scanners from '@/scenograph/overlays/scanners.js';
import Sensors from '@/scenograph/overlays/sensors.js';

export default class Overlays {
    axis_orbit;

    hud;

    missile_warnings;

    scanners;

    sensors;

    constructor() {}

    /**
     * Create or show the axis-orbit chrome. Hangar uses this without full flight HUD.
     */
    ensureAxisOrbit( show = true ) {
        if ( show ) {
            if ( ! this.axis_orbit ) {
                this.axis_orbit = new AxisOrbit();
                l.current_scene.animation_queue.push( this.axis_orbit.animate );
            }
            this.axis_orbit.setVisible( true );
            return;
        }

        if ( this.axis_orbit ) {
            this.axis_orbit.setVisible( false );
        }
    }

    activate() {
        // Heads Up Display (HUD): layout/alerts on rAF; instruments on UI timer.
        l.scenograph.overlays.hud = new HeadsUpDisplay();
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.hud.layout.animate
        );
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.hud.combatAlerts.animate
        );
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.hud.instruments.update',
            data: []
        } );
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.hud.afterburner.update',
            data: []
        } );
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.hud.lockedTargets.update',
            data: []
        } );
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.hud.countermeasures.update',
            data: []
        } );

        // Mini Map.
        l.scenograph.overlays.map = new Map();
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.map.animate
        );

        // Axis orbit control under the minimap (flight and hangar).
        this.ensureAxisOrbit( true );

        // Modal 3D sensors overlay (opened from the minimap).
        l.scenograph.overlays.sensors = new Sensors();
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.sensors.animate
        );

        // Scanners.
        l.scenograph.overlays.scanners = new Scanners();
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.scanners.animate
        );

        // Inbound missile warning squares.
        l.scenograph.overlays.missile_warnings = new MissileWarnings();
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.missile_warnings.animate
        );

        l.ui.update_queue.push( {
            callback: 'l.scenograph.controls.touch.weapons.update',
            data: []
        } );

    }

    deactivate() {
        const drop = new Set();

        if ( this.hud ) {
            drop.add( this.hud.layout.animate );
            drop.add( this.hud.combatAlerts.animate );
            if ( this.hud.container ) {
                this.hud.container.innerHTML = '';
            }
            this.hud = false;
        }

        if ( this.map ) {
            drop.add( this.map.animate );
            if ( this.map.container ) {
                this.map.container.innerHTML = '';
                this.map.container.style.display = 'none';
            }
            this.map = false;
        }

        if ( this.axis_orbit ) {
            drop.add( this.axis_orbit.animate );
            this.axis_orbit.dispose();
            this.axis_orbit = false;
        }

        if ( this.sensors ) {
            drop.add( this.sensors.animate );
            this.sensors.dispose();
            this.sensors = false;
        }

        if ( this.scanners ) {
            drop.add( this.scanners.animate );
            if ( this.scanners.container ) {
                this.scanners.container.innerHTML = '';
            }
            this.scanners = false;
        }

        if ( this.missile_warnings ) {
            drop.add( this.missile_warnings.animate );
            if ( this.missile_warnings.container ) {
                this.missile_warnings.container.innerHTML = '';
            }
            this.missile_warnings = false;
        }

        const lockMarker = document.querySelector( '#game_overlay #visual_lock_marker' );
        if ( lockMarker ) {
            lockMarker.hidden = true;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( player && typeof player.clearVisualLock === 'function' ) {
            player.clearVisualLock();
        }

        if ( drop.size ) {
            l.current_scene.animation_queue = l.current_scene.animation_queue.filter(
                fn => ! drop.has( fn )
            );
        }

        if ( l.ui && l.ui.update_queue ) {
            l.ui.update_queue = l.ui.update_queue.filter(
                item => item.callback !== 'l.scenograph.controls.touch.weapons.update'
                    && item.callback !== 'l.scenograph.overlays.hud.instruments.update'
                    && item.callback !== 'l.scenograph.overlays.hud.afterburner.update'
                    && item.callback !== 'l.scenograph.overlays.hud.lockedTargets.update'
                    && item.callback !== 'l.scenograph.overlays.hud.countermeasures.update'
                    && item.callback !== 'l.scenograph.overlays.sensors.refreshContactsTable'
            );
        }
    }
}
