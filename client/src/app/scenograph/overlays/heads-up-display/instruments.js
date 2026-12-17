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
import { getPlayerShip } from '@/helpers/combat.js';
import { syncHullMeter } from '@/scenograph/overlays/heads-up-display/hull_integrity.js';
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
    update() {
        const instruments = l.scenograph.overlays.hud
            && l.scenograph.overlays.hud.instruments;
        if ( ! instruments ) {
            return;
        }

        const ship = getPlayerShip();
        if ( ! ship ) {
            return;
        }

        let aspd = -instruments.frameToSecond( ship.airSpeed );
        instruments.aspdElement.innerHTML = `AIRSPEED: ${aspd}km/h`;

        let vspd = instruments.frameToSecond( ship.verticalSpeed );
        instruments.vspdElement.innerHTML = `VERT. SPD: ${vspd}km/h`;

        let heading = THREE.MathUtils.radToDeg( l.scenograph.actors.player.vehicle.mesh.rotation.y );
        heading = heading % 360;
        if ( heading < 0 ) {
            heading += 360;
        }
        heading = Math.round( 360 - heading );
        instruments.headingElement.innerHTML = `HEADING: ${heading}°`;

        const elevation = Math.round( l.scenograph.actors.player.vehicle.mesh.position.y * 100 ) / 100;
        instruments.elevationElement.innerHTML = `ELEVATION: ${elevation}m`;

        instruments.previousPlayerHitPoints = syncHullMeter(
            instruments.hullRow,
            ship,
            instruments.previousPlayerHitPoints
        );

        const charge = Math.max( 0, Math.min( 1, ship.capacitor ) );
        const chargePct = Math.round( charge * 100 );
        const lit = Math.round( charge * CAPACITOR_SEGMENTS );
        const afterburning = Math.abs( ship.airSpeed ) > ship.cruiseForward;
        let trend = 'steady';
        const segments = instruments.capacitorSegments;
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

        for ( i = 0; i < instruments.powerSegments.length; i++ ) {
            instruments.powerSegments[ i ].classList.toggle( 'on', i < powerLit );
        }

        instruments.capacitorPctElement.textContent = chargePct + '%';
        instruments.powerPctElement.textContent = powerPct + '%';
        instruments.capacitorTrend.classList.remove( 'up', 'down', 'steady' );
        instruments.capacitorTrend.classList.add( trend );
        instruments.capacitorElement.classList.toggle( 'draining', trend === 'down' );
        instruments.capacitorElement.classList.toggle( 'charging', trend === 'up' );
        instruments.capacitorElement.classList.toggle( 'empty', charge <= 0 );
        instruments.capacitorElement.classList.toggle(
            'low-power',
            typeof ship.isLowPower === 'function' && ship.isLowPower()
        );
        instruments.pwrRow.classList.toggle( 'in-use', powerInUse );
        instruments.crystalCountElement.textContent = String( crystalCount );
        if ( instruments.crystalIcon ) {
            instruments.crystalIcon.src = crystalCount > 0 ? CRYSTAL_ICON_CHARGED : CRYSTAL_ICON_EMPTY;
        }
    }

}
