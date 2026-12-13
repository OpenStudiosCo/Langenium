/**
 * @name            HudInstruments
 * @description     Flight readouts, hull, capacitor and crystal power
 * @namespace       l.scenograph.overlays.hud.instruments
 * @memberof        l.scenograph.overlays.hud
 */

import l from '@/helpers/l.js';
import {
    chargedUnitCount,
    findDrainSlot,
} from '#/game/src/items/langeniumCrystal';
import { syncHullMeter } from '@/scenograph/overlays/hull_integrity.js';
import {
    CAPACITOR_SEGMENTS,
    CRYSTAL_ICON_CHARGED,
    CRYSTAL_ICON_EMPTY,
} from '@/scenograph/overlays/heads-up-display/constants.js';
import * as THREE from 'three';

export default class HudInstruments {

    hud;
    aspdElement;
    vspdElement;
    headingElement;
    elevationElement;
    capacitorPanel;
    capacitorElement;
    hullRow;
    capRow;
    pwrRow;
    capacitorSegments;
    powerSegments;
    capacitorPctElement;
    powerPctElement;
    capacitorTrend;
    capacitorCaret;
    crystalIcon;
    crystalCountElement;
    inventoryButton;
    previousPlayerHitPoints;

    constructor( hud ) {
        this.hud = hud;
        this.previousPlayerHitPoints = null;

        this.aspdElement = hud.container.querySelector( '#hud-aspd' );
        this.vspdElement = hud.container.querySelector( '#hud-vspd' );
        this.headingElement = hud.container.querySelector( '#hud-head' );
        this.elevationElement = hud.container.querySelector( '#hud-elev' );

        this.capacitorPanel = hud.container.querySelector( '#hud-capacitor-panel' );
        this.capacitorElement = this.capacitorPanel.querySelector( '#hud-capacitor' );
        this.hullRow = this.capacitorElement.querySelector( '.fuel-row.hull' );
        this.capRow = this.capacitorElement.querySelector( '.fuel-row.cap' );
        this.pwrRow = this.capacitorElement.querySelector( '.fuel-row.pwr' );
        this.capacitorSegments = this.capRow.querySelectorAll( '.seg' );
        this.powerSegments = this.pwrRow.querySelectorAll( '.seg' );
        this.capacitorPctElement = this.capRow.querySelector( '.pct' );
        this.powerPctElement = this.pwrRow.querySelector( '.pct' );
        this.capacitorTrend = this.capRow.querySelector( '.trend' );
        this.capacitorCaret = this.capRow.querySelector( '.caret' );
        this.crystalIcon = this.capacitorElement.querySelector( '.crystal-icon' );
        this.crystalCountElement = this.capacitorElement.querySelector( '.crystal-count' );

        this.bindInventoryButton();
    }

    /**
     * bindInventoryButton
     */
    bindInventoryButton() {
        this.inventoryButton = this.capacitorPanel.querySelector( '#hud-inventory' );
        if ( ! this.inventoryButton ) {
            return;
        }

        this.inventoryButton.addEventListener( 'click', function ( event ) {
            event.preventDefault();
            if ( ! l.ui || ! l.ui.inventory ) {
                return;
            }
            l.ui.inventory.toggleAircraftInventory();
        } );
    }

    /**
     * frameToSecond
     */
    frameToSecond( metersPerFrame ) {
        let metersPerSecond = metersPerFrame * l.current_scene.stats.fps;
        metersPerSecond = Math.round( metersPerSecond * 100 ) / 100;
        return metersPerSecond;
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof HudInstruments
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update( ship ) {
        const hud = this.hud;

        let aspd = -this.frameToSecond( ship.airSpeed );
        this.aspdElement.innerHTML = `AIRSPEED: ${aspd}km/h`;

        let vspd = this.frameToSecond( ship.verticalSpeed );
        this.vspdElement.innerHTML = `VERT. SPD: ${vspd}km/h`;

        let heading = THREE.MathUtils.radToDeg( l.scenograph.actors.player.vehicle.mesh.rotation.y );
        heading = heading % 360;
        if ( heading < 0 ) {
            heading += 360;
        }
        heading = Math.round( 360 - heading );
        this.headingElement.innerHTML = `HEADING: ${heading}°`;

        const elevation = Math.round( l.scenograph.actors.player.vehicle.mesh.position.y * 100 ) / 100;
        this.elevationElement.innerHTML = `ELEVATION: ${elevation}m`;

        this.previousPlayerHitPoints = syncHullMeter(
            this.hullRow,
            ship,
            this.previousPlayerHitPoints
        );

        const charge = Math.max( 0, Math.min( 1, ship.capacitor ) );
        const chargePct = Math.round( charge * 100 );
        const lit = Math.round( charge * CAPACITOR_SEGMENTS );
        const afterburning = Math.abs( ship.airSpeed ) > ship.cruiseForward;
        let trend = 'steady';
        const segments = this.capacitorSegments;
        let i = 0;
        const inventory = ship.inventory || null;
        const crystalCount = inventory ? chargedUnitCount( inventory ) : 0;
        const drainSlot = inventory ? findDrainSlot( inventory ) : -1;
        let powerCharge = 0;
        let powerCapacity = 0;
        let powerPct = 0;
        let powerLit = 0;
        let powerInUse = false;
        let drainItem = null;

        for ( i = 0; i < segments.length; i++ ) {
            segments[ i ].classList.toggle( 'on', i < lit );
        }

        if ( afterburning && charge > 0 ) {
            trend = 'down';
        }
        else if ( ! afterburning && charge < 1 ) {
            trend = 'up';
        }

        if ( inventory && drainSlot >= 0 ) {
            drainItem = inventory.get( drainSlot );
            if ( drainItem ) {
                powerCapacity = drainItem.capacity === undefined ? 0 : Math.max( 0, drainItem.capacity );
                powerCharge = drainItem.charge === undefined
                    ? 0
                    : Math.max( 0, Math.min( powerCapacity, drainItem.charge ) );
            }
        }

        if ( powerCapacity > 0 ) {
            powerPct = Math.round( ( powerCharge / powerCapacity ) * 100 );
            powerLit = Math.round( ( powerCharge / powerCapacity ) * CAPACITOR_SEGMENTS );
        }

        powerInUse = charge < 1 && drainSlot >= 0;

        for ( i = 0; i < this.powerSegments.length; i++ ) {
            this.powerSegments[ i ].classList.toggle( 'on', i < powerLit );
        }

        this.capacitorPctElement.textContent = chargePct + '%';
        this.powerPctElement.textContent = powerPct + '%';
        this.capacitorTrend.classList.remove( 'up', 'down', 'steady' );
        this.capacitorTrend.classList.add( trend );
        this.capacitorElement.classList.toggle( 'draining', trend === 'down' );
        this.capacitorElement.classList.toggle( 'charging', trend === 'up' );
        this.capacitorElement.classList.toggle( 'empty', charge <= 0 );
        this.capacitorElement.classList.toggle(
            'low-power',
            typeof ship.isLowPower === 'function' && ship.isLowPower()
        );
        this.pwrRow.classList.toggle( 'in-use', powerInUse );
        this.crystalCountElement.textContent = String( crystalCount );
        if ( this.crystalIcon ) {
            this.crystalIcon.src = crystalCount > 0 ? CRYSTAL_ICON_CHARGED : CRYSTAL_ICON_EMPTY;
        }

        hud.afterburner.lamp.classList.toggle( 'on', afterburning );
        hud.afterburner.update( ship );
    }

}
