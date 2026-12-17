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
import Sensors from '@/scenograph/overlays/sensors.js';

export default class Overlays {
    axis_orbit;

    hud;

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
        // Heads Up Display (HUD): instruments on UI timer; 3D-tracked markers on rAF.
        l.scenograph.overlays.hud = new HeadsUpDisplay();
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.hud.layout.update',
            data: []
        } );
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.hud.combatAlerts.update',
            data: []
        } );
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
        // Order: scene (size/orbit) → chart frustum → scanner pulse → blips → markers → present.
        l.scenograph.overlays.sensors = new Sensors();
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.sensors.scene.animate
        );
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.sensors.chart.animate
        );
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.sensors.scannerPulse.animate
        );
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.sensors.contactBlips.animate
        );
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.sensors.domMarkers.animate
        );
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.sensors.animate
        );
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.sensors.contactsTable.update',
            data: []
        } );
        l.ui.update_queue.push( {
            callback: 'l.scenograph.overlays.sensors.selection.update',
            data: []
        } );

        // HUD scanners then missile markers (markers reuse this frame's frustum).
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.hud.scanners.animate
        );
        l.current_scene.animation_queue.push(
            l.scenograph.overlays.hud.missileIncoming.animate
        );

        l.ui.update_queue.push( {
            callback: 'l.scenograph.controls.touch.weapons.update',
            data: []
        } );

    }

    deactivate() {
        const drop = new Set();

        if ( this.hud ) {
            if ( this.hud.scanners ) {
                drop.add( this.hud.scanners.animate );
            }
            if ( this.hud.missileIncoming ) {
                drop.add( this.hud.missileIncoming.animate );
            }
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
            drop.add( this.sensors.scene.animate );
            drop.add( this.sensors.chart.animate );
            drop.add( this.sensors.scannerPulse.animate );
            drop.add( this.sensors.contactBlips.animate );
            drop.add( this.sensors.domMarkers.animate );
            drop.add( this.sensors.animate );
            this.sensors.dispose();
            this.sensors = false;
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
                    && item.callback !== 'l.scenograph.overlays.hud.layout.update'
                    && item.callback !== 'l.scenograph.overlays.hud.combatAlerts.update'
                    && item.callback !== 'l.scenograph.overlays.hud.instruments.update'
                    && item.callback !== 'l.scenograph.overlays.hud.afterburner.update'
                    && item.callback !== 'l.scenograph.overlays.hud.lockedTargets.update'
                    && item.callback !== 'l.scenograph.overlays.hud.countermeasures.update'
                    && item.callback !== 'l.scenograph.overlays.sensors.contactsTable.update'
                    && item.callback !== 'l.scenograph.overlays.sensors.selection.update'
            );
        }
    }
}
