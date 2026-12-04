/***
 * @name            Heads Up Display (HUD)
 * @description     Draws aircraft HUD
 * @namespace       l.scenograph.overlays.hud
 * @memberof        l.scenograph.overlays
 * @global
 */

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';
import {
    chargedUnitCount,
    findDrainSlot,
} from '#/game/src/items/langeniumCrystal';
import {
    clearHullMeter,
    syncHullMeter,
} from '@/scenograph/overlays/hull_integrity.js';
import { missilesTargetingCached } from '#/game/src/combat/threats';
import { drainCombatEvents } from '#/game/src/combat/events';
import { combatantDisplayName } from '#/game/src/combat/naming';
import { appendCombatEventsToLog } from '@/ui/combat_log.js';

/**
 * Vendor libs and base class.
 */
import * as THREE from "three";

const CAPACITOR_SEGMENTS = 20;
const CRYSTAL_ICON_CHARGED = '/assets/item_icons/langenium_crystal/charged.webp';
const CRYSTAL_ICON_EMPTY = '/assets/item_icons/langenium_crystal/empty.webp';

export default class HeadsUpDisplay {

    constructor() {

        this.container = document.querySelector('#game_overlay #hud');

        this.portraitMode = l.scenograph.cameras.player.aspect < 0.88;
        this.compactMode = false;
        this.afterburnerTrayOpen = false;
        this.previousPlayerHitPoints = null;
        this.lockedTargetHitPoints = {};

        // Clone the Pug shell only while flight overlays are active.
        // deactivate() clears #hud, matching the previous createElement lifecycle.
        const shell = document.querySelector( '#templates #hud_shell' );
        if ( shell ) {
            this.container.appendChild( shell.content.cloneNode( true ) );
        }

        this.lineElement = this.container.querySelector( '#hud-lines' );
        this.aspdElement = this.container.querySelector( '#hud-aspd' );
        this.vspdElement = this.container.querySelector( '#hud-vspd' );
        this.headingElement = this.container.querySelector( '#hud-head' );
        this.elevationElement = this.container.querySelector( '#hud-elev' );

        this.lockedTargetsElement = this.container.querySelector( '#hud-locked-targets' );
        const lockedTargetTemplate = document.querySelector( '#templates #hud_locked_target' );
        this.lockedTargetTemplate = lockedTargetTemplate
            ? lockedTargetTemplate.content.firstElementChild
            : null;

        if ( this.lockedTargetsElement ) {
            this.lockedTargetsElement.addEventListener( 'click', ( event ) => {
                this.onLockedTargetClick( event );
            } );
        }

        this.missileWarningElement = this.container.querySelector( '#hud-missile-warning' );
        this.combatFeedbackElement = this.container.querySelector( '#hud-combat-feedback' );
        this.combatFeedbackUntil = 0;
        this.combatFeedbackPriority = 0;
        this.countermeasuresElement = this.container.querySelector( '#hud-countermeasures' );
        this.cmChargesElement = this.countermeasuresElement
            ? this.countermeasuresElement.querySelector( '.cm-charges' )
            : null;
        this.cmCooldownElement = this.countermeasuresElement
            ? this.countermeasuresElement.querySelector( '.cm-cooldown' )
            : null;

        this.capacitorPanel = this.container.querySelector( '#hud-capacitor-panel' );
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
        this.afterburnerControls = this.capacitorPanel.querySelector( '.afterburner-controls' );
        this.afterburnerFooter = this.afterburnerControls.querySelector( '.afterburner-footer' );
        this.afterburnerLamp = this.afterburnerControls.querySelector( '.afterburner-lamp' );
        this.autoAfterburnerSwitch = this.afterburnerControls.querySelector( '.auto-switch' );
        this.thresholdDial = this.afterburnerControls.querySelector( '.threshold-dial' );
        this.thresholdDialNeedle = this.thresholdDial.querySelector( '.needle' );
        this.thresholdDialValue = this.thresholdDial.querySelector( '.dial-value' );

        this.bindAfterburnerControls();
        this.bindAfterburnerTray();
        this.bindInventoryButton();

    }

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

    // Mobile/compact: tray collapses to lamp + label; slide/tap opens controls.
    bindAfterburnerTray() {
        let hud = this;
        let startX = 0;
        let startY = 0;
        let tracking = false;

        function toggleTray() {
            if ( ! hud.compactMode ) {
                return;
            }
            hud.setAfterburnerTrayOpen( ! hud.afterburnerTrayOpen );
        }

        function onFooterPointerDown( event ) {
            if ( ! hud.compactMode ) {
                return;
            }
            tracking = true;
            startX = event.clientX;
            startY = event.clientY;
            if ( hud.afterburnerFooter.setPointerCapture && event.pointerId !== undefined ) {
                hud.afterburnerFooter.setPointerCapture( event.pointerId );
            }
            event.preventDefault();
        }

        function onFooterPointerUp( event ) {
            if ( ! tracking ) {
                return;
            }
            tracking = false;
            let dx = event.clientX - startX;
            let dy = event.clientY - startY;
            // Portrait: tray slides in from the left. Wide: tray slides up from bottom.
            if ( hud.portraitMode ) {
                if ( dx > 24 ) {
                    hud.setAfterburnerTrayOpen( true );
                }
                else if ( dx < -24 ) {
                    hud.setAfterburnerTrayOpen( false );
                }
                else {
                    toggleTray();
                }
            }
            else if ( dy < -24 ) {
                hud.setAfterburnerTrayOpen( true );
            }
            else if ( dy > 24 ) {
                hud.setAfterburnerTrayOpen( false );
            }
            else {
                toggleTray();
            }
            event.preventDefault();
        }

        this.afterburnerFooter.addEventListener( 'pointerdown', onFooterPointerDown );
        this.afterburnerFooter.addEventListener( 'pointerup', onFooterPointerUp );
        this.afterburnerFooter.addEventListener( 'pointercancel', function () {
            tracking = false;
        } );
        this.afterburnerFooter.addEventListener( 'keydown', function ( event ) {
            if ( event.key === 'Enter' || event.key === ' ' ) {
                toggleTray();
                event.preventDefault();
            }
        } );

        // Tap outside an open tray to collapse it.
        document.addEventListener( 'pointerdown', function ( event ) {
            if ( ! hud.compactMode || ! hud.afterburnerTrayOpen ) {
                return;
            }
            if ( hud.afterburnerControls.contains( event.target ) ) {
                return;
            }
            hud.setAfterburnerTrayOpen( false );
        }, true );
    }

    setAfterburnerTrayOpen( open ) {
        this.afterburnerTrayOpen = !! open;
        this.afterburnerControls.classList.toggle( 'expanded', this.afterburnerTrayOpen );
        this.afterburnerControls.classList.toggle( 'collapsed', ! this.afterburnerTrayOpen );
        this.afterburnerControls.setAttribute( 'aria-expanded', this.afterburnerTrayOpen ? 'true' : 'false' );
    }

    syncCompactLayout() {
        let aspect = l.scenograph.cameras.player.aspect;
        let portrait = aspect < 0.88;
        let compact = portrait
            || window.innerHeight <= 520
            || ( aspect >= 1 && window.innerWidth <= 920 );
        let wasCompact = this.compactMode;

        this.portraitMode = portrait;
        this.compactMode = compact;
        this.container.classList.toggle( 'portrait', portrait );
        this.container.classList.toggle( 'compact', compact );

        if ( compact && ! wasCompact ) {
            this.afterburnerControls.classList.add( 'tray' );
            this.setAfterburnerTrayOpen( false );
        }
        else if ( ! compact && wasCompact ) {
            this.afterburnerControls.classList.remove( 'tray', 'collapsed', 'expanded' );
            this.afterburnerTrayOpen = false;
            this.afterburnerControls.setAttribute( 'aria-expanded', 'true' );
        }

        this.syncLockedTargetsLayout();
    }

    /**
     * Compact layouts: park the combat strip below map / capacitor / Recentre
     * using measured boxes so it never sits underneath the capacitor card.
     */
    syncLockedTargetsLayout() {
        const strip = this.lockedTargetsElement;
        if ( ! strip ) {
            return;
        }

        if ( ! this.compactMode ) {
            strip.style.top = '';
            strip.style.left = '';
            strip.style.right = '';
            strip.style.transform = '';
            strip.style.maxWidth = '';
            strip.style.zIndex = '';
            return;
        }

        const hudRect = this.container.getBoundingClientRect();
        let clearBottom = 0;

        const pushBottom = ( element ) => {
            if ( ! element ) {
                return;
            }
            const style = window.getComputedStyle( element );
            if ( style.display === 'none' || style.visibility === 'hidden' ) {
                return;
            }
            const rect = element.getBoundingClientRect();
            if ( rect.height <= 0 || rect.width <= 0 ) {
                return;
            }
            clearBottom = Math.max( clearBottom, rect.bottom - hudRect.top );
        };

        pushBottom( this.capacitorElement );
        pushBottom( document.querySelector( '#game_overlay #map' ) );
        pushBottom( document.querySelector( '#game_overlay #axis_orbit' ) );

        // Fallback if nothing measured yet (first frame before layout).
        if ( clearBottom < 48 ) {
            clearBottom = this.portraitMode ? 180 : 140;
        }

        // Right edge matches the capacitor card (same inset from the screen edge).
        let rightInset = 12;
        if ( this.capacitorElement ) {
            const capStyle = window.getComputedStyle( this.capacitorElement );
            if ( capStyle.display !== 'none' && capStyle.visibility !== 'hidden' ) {
                const capRect = this.capacitorElement.getBoundingClientRect();
                if ( capRect.width > 0 ) {
                    rightInset = Math.max( 0, hudRect.right - capRect.right );
                }
            }
        }

        strip.style.top = Math.ceil( clearBottom + 10 ) + 'px';
        strip.style.left = 'auto';
        strip.style.right = Math.round( rightInset ) + 'px';
        strip.style.transform = 'none';
        strip.style.maxWidth = 'min(20rem, calc(100dvw - 1.5rem))';
        strip.style.zIndex = '6';
    }

    bindAfterburnerControls() {
        let hud = this;

        this.autoAfterburnerSwitch.addEventListener( 'click', function () {
            let ship = hud.getPlayerShip();
            if ( ! ship ) {
                return;
            }
            ship.autoAfterburner = ! ship.autoAfterburner;
            hud.syncAfterburnerControls( ship );
        } );

        let dragging = false;

        function applyDialFromEvent( event ) {
            let ship = hud.getPlayerShip();
            if ( ! ship || ! ship.autoAfterburner ) {
                return;
            }
            let point = event.touches && event.touches[ 0 ] ? event.touches[ 0 ] : event;
            if ( point.clientX === undefined && event.changedTouches && event.changedTouches[ 0 ] ) {
                point = event.changedTouches[ 0 ];
            }
            hud.setThresholdFromPointer( ship, point.clientX, point.clientY );
        }

        function onPointerDown( event ) {
            let ship = hud.getPlayerShip();
            if ( ! ship || ! ship.autoAfterburner ) {
                return;
            }
            dragging = true;
            hud.thresholdDial.classList.add( 'active' );
            if ( hud.thresholdDial.setPointerCapture && event.pointerId !== undefined ) {
                hud.thresholdDial.setPointerCapture( event.pointerId );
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
            hud.thresholdDial.classList.remove( 'active' );
            if ( hud.thresholdDial.releasePointerCapture && event.pointerId !== undefined ) {
                try {
                    hud.thresholdDial.releasePointerCapture( event.pointerId );
                }
                catch ( e ) {}
            }
            event.preventDefault();
        }

        this.thresholdDial.addEventListener( 'pointerdown', onPointerDown );
        this.thresholdDial.addEventListener( 'pointermove', onPointerMove );
        this.thresholdDial.addEventListener( 'pointerup', onPointerUp );
        this.thresholdDial.addEventListener( 'pointercancel', onPointerUp );

        // Keyboard: arrow keys nudge threshold in segment steps.
        this.thresholdDial.addEventListener( 'keydown', function ( event ) {
            let ship = hud.getPlayerShip();
            if ( ! ship || ! ship.autoAfterburner ) {
                return;
            }
            let step = 1 / CAPACITOR_SEGMENTS;
            if ( event.key === 'ArrowRight' || event.key === 'ArrowUp' ) {
                ship.afterburnerThreshold = Math.min( 1, ship.afterburnerThreshold + step );
                hud.syncAfterburnerControls( ship );
                event.preventDefault();
            }
            else if ( event.key === 'ArrowLeft' || event.key === 'ArrowDown' ) {
                ship.afterburnerThreshold = Math.max( 0, ship.afterburnerThreshold - step );
                hud.syncAfterburnerControls( ship );
                event.preventDefault();
            }
        } );
    }

    getPlayerShip() {
        if (
            ! l.scenograph.actors
            || ! l.scenograph.actors.player
            || ! l.scenograph.actors.player.vehicle
            || ! l.scenograph.actors.player.vehicle.mesh
            || ! l.scenograph.actors.player.vehicle.mesh.userData.object
        ) {
            return false;
        }
        return l.scenograph.actors.player.vehicle.mesh.userData.object;
    }

    getPlayerMesh() {
        if (
            ! l.scenograph.actors
            || ! l.scenograph.actors.player
            || ! l.scenograph.actors.player.vehicle
            || ! l.scenograph.actors.player.vehicle.mesh
        ) {
            return null;
        }
        return l.scenograph.actors.player.vehicle.mesh;
    }

    /**
     * Locked hostiles currently held by the player scanners.
     */
    getLockedHostileTargets() {
        let playerMesh = this.getPlayerMesh();
        let playerObject = playerMesh && playerMesh.userData.object;
        let scanners = playerMesh
            && playerMesh.userData.actor
            && playerMesh.userData.actor.scanners;
        let targets = scanners && scanners.targets ? scanners.targets : [];
        let locked = [];
        let i = 0;
        let target = null;
        let object = null;

        for ( i = 0; i < targets.length; i++ ) {
            target = targets[ i ];
            object = target && target.mesh && target.mesh.userData
                ? target.mesh.userData.object
                : null;

            if ( ! target || ! target.locked || ! object ) {
                continue;
            }

            // Only ships with hull integrity belong in the combat strip.
            if ( typeof object.hitPoints !== 'number' ) {
                continue;
            }

            // Match weapons: only opposing standing counts as a hostile lock.
            if (
                playerObject
                && object.hasOwnProperty( 'standing' )
                && object.standing === playerObject.standing
            ) {
                continue;
            }

            locked.push( target );
        }

        return locked;
    }

    formatTargetDistance( meters ) {
        if ( meters > 1000 ) {
            return ( Math.round( meters / 10 ) / 100 ) + 'km';
        }
        return Math.round( meters ) + 'm';
    }

    targetDisplayName( mesh ) {
        if ( ! mesh ) {
            return 'Unknown';
        }
        if ( mesh.name ) {
            return mesh.name;
        }
        if ( mesh.userData && mesh.userData.objectClass ) {
            return mesh.userData.objectClass;
        }
        return 'Unknown';
    }

    ensureLockedTargetCard( uuid ) {
        let card = this.lockedTargetsElement.querySelector(
            '.hud-locked-target[data-uuid="' + uuid + '"]'
        );
        if ( card ) {
            return card;
        }
        if ( ! this.lockedTargetTemplate ) {
            return null;
        }

        card = this.lockedTargetTemplate.cloneNode( true );
        card.dataset.uuid = uuid;
        this.lockedTargetsElement.appendChild( card );
        return card;
    }

    /**
     * Combat-strip Lock on → camera visual lock (not the weapons-system target).
     */
    onLockedTargetClick( event ) {
        const button = event.target.closest( '[data-action="visual-lock"]' );
        if ( ! button ) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        const card = button.closest( '.hud-locked-target' );
        const uuid = card && card.dataset.uuid;
        if ( ! uuid ) {
            return;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( ! player || typeof player.setVisualLock !== 'function' ) {
            return;
        }

        // Toggle off if this card is already the visual lock.
        if (
            player.visualLockTarget
            && player.visualLockTarget.uuid === uuid
        ) {
            player.clearVisualLock();
            return;
        }

        const locked = this.getLockedHostileTargets();
        for ( let i = 0; i < locked.length; i++ ) {
            if ( locked[ i ].mesh && locked[ i ].mesh.uuid === uuid ) {
                player.setVisualLock( locked[ i ].mesh );
                return;
            }
        }
    }

    /**
     * Reconcile the locked-target strip with live scanner locks.
     */
    syncLockedTargets() {
        let hud = this;
        if ( ! hud.lockedTargetsElement ) {
            return;
        }

        let playerMesh = hud.getPlayerMesh();
        let locked = hud.getLockedHostileTargets();
        let seen = {};
        let i = 0;
        let target = null;
        let uuid = null;
        let card = null;
        let object = null;
        let distance = 0;
        let nameElement = null;
        let distanceElement = null;
        let lockButton = null;
        let meter = null;
        let previous = null;
        let stale = null;
        let player = l.scenograph.actors && l.scenograph.actors.player;
        let visualLockUuid = player && player.visualLockTarget
            ? player.visualLockTarget.uuid
            : null;

        for ( i = 0; i < locked.length; i++ ) {
            target = locked[ i ];
            uuid = target.mesh.uuid;
            seen[ uuid ] = true;
            card = hud.ensureLockedTargetCard( uuid );
            if ( ! card ) {
                continue;
            }

            object = target.mesh.userData.object;
            nameElement = card.querySelector( '.name' );
            distanceElement = card.querySelector( '.distance' );
            lockButton = card.querySelector( '[data-action="visual-lock"]' );
            meter = card.querySelector( '.hull-meter' );

            if ( nameElement ) {
                nameElement.textContent = hud.targetDisplayName( target.mesh );
            }

            if ( distanceElement && playerMesh ) {
                distance = target.mesh.position.distanceTo( playerMesh.position );
                distanceElement.textContent = hud.formatTargetDistance( distance );
            }

            if ( lockButton ) {
                const isActive = visualLockUuid === uuid;
                lockButton.classList.toggle( 'is-active', isActive );
                lockButton.setAttribute( 'aria-pressed', isActive ? 'true' : 'false' );
                lockButton.setAttribute(
                    'aria-label',
                    isActive ? 'Release visual lock' : 'Lock camera on target'
                );
            }

            previous = hud.lockedTargetHitPoints[ uuid ];
            hud.lockedTargetHitPoints[ uuid ] = syncHullMeter( meter, object, previous );
        }

        stale = hud.lockedTargetsElement.querySelectorAll( '.hud-locked-target' );
        for ( i = 0; i < stale.length; i++ ) {
            card = stale[ i ];
            uuid = card.dataset.uuid;
            if ( seen[ uuid ] ) {
                continue;
            }
            meter = card.querySelector( '.hull-meter' );
            clearHullMeter( meter );
            delete hud.lockedTargetHitPoints[ uuid ];
            card.remove();
        }

        hud.lockedTargetsElement.hidden = locked.length === 0;
        hud.syncLockedTargetsLayout();
    }

    // Map pointer position around the dial to a 0..1 threshold (snapped to segments).
    setThresholdFromPointer( ship, clientX, clientY ) {
        let rect = this.thresholdDial.getBoundingClientRect();
        let cx = rect.left + rect.width / 2;
        let cy = rect.top + rect.height / 2;
        // 0 = up, increasing clockwise; usable sweep is -135deg .. +135deg.
        let angle = Math.atan2( clientX - cx, cy - clientY );
        let start = -Math.PI * 0.75;
        let end = Math.PI * 0.75;
        let t = ( angle - start ) / ( end - start );
        t = Math.max( 0, Math.min( 1, t ) );
        // Snap to segment steps (5%).
        t = Math.round( t * CAPACITOR_SEGMENTS ) / CAPACITOR_SEGMENTS;
        ship.afterburnerThreshold = t;
        this.syncAfterburnerControls( ship );
    }

    syncAfterburnerControls( ship ) {
        let auto = !! ship.autoAfterburner;
        let threshold = Math.max( 0, Math.min( 1, ship.afterburnerThreshold ) );
        let pct = Math.round( threshold * 100 );
        // Needle: -135deg (0%) → +135deg (100%).
        let needleDeg = -135 + threshold * 270;

        this.afterburnerControls.classList.toggle( 'auto-on', auto );
        this.autoAfterburnerSwitch.classList.toggle( 'on', auto );
        this.autoAfterburnerSwitch.setAttribute( 'aria-pressed', auto ? 'true' : 'false' );
        this.thresholdDial.classList.toggle( 'disabled', ! auto );
        this.thresholdDial.setAttribute( 'aria-valuenow', String( pct ) );
        this.thresholdDialNeedle.style.transform = 'translateX(-50%) rotate(' + needleDeg + 'deg)';
        this.thresholdDialValue.textContent = pct + '%';

        this.capacitorCaret.style.left = ( threshold * 100 ) + '%';
        this.capacitorCaret.style.display = auto ? 'block' : 'none';
        this.capacitorElement.classList.toggle( 'auto-off', ! auto );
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

        hud.syncCompactLayout();

        const now = ( l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : Date.now();
        hud.consumeCombatEvents( now );
        hud.syncInboundWarning( now );
    }

    /**
     * UI-timer instruments: speeds, hull meters, locked strip, CM charges, capacitor.
     *
     * @method updateInstruments
     * @memberof HeadsUpDisplay
     * @global
     */
    updateInstruments() {
        const hud = l.scenograph.overlays.hud;
        if ( ! hud ) {
            return;
        }

        const ship = hud.getPlayerShip();
        if ( ! ship ) {
            return;
        }

        let aspd = -hud.frameToSecond( ship.airSpeed );
        hud.aspdElement.innerHTML = `AIRSPEED: ${aspd}km/h`;

        let vspd = hud.frameToSecond( ship.verticalSpeed );
        hud.vspdElement.innerHTML = `VERT. SPD: ${vspd}km/h`;

        let heading = THREE.MathUtils.radToDeg( l.scenograph.actors.player.vehicle.mesh.rotation.y );
        heading = heading % 360;
        if ( heading < 0 ) {
            heading += 360;
        }
        heading = Math.round( 360 - heading );
        hud.headingElement.innerHTML = `HEADING: ${heading}°`;

        let elevation = Math.round( l.scenograph.actors.player.vehicle.mesh.position.y * 100 ) / 100;
        hud.elevationElement.innerHTML = `ELEVATION: ${elevation}m`;

        hud.previousPlayerHitPoints = syncHullMeter(
            hud.hullRow,
            ship,
            hud.previousPlayerHitPoints
        );
        hud.syncLockedTargets();
        hud.syncCountermeasureStatus();

        let charge = Math.max( 0, Math.min( 1, ship.capacitor ) );
        let chargePct = Math.round( charge * 100 );
        let lit = Math.round( charge * CAPACITOR_SEGMENTS );
        let afterburning = Math.abs( ship.airSpeed ) > ship.cruiseForward;
        let trend = 'steady';
        let segments = hud.capacitorSegments;
        let i = 0;
        let inventory = ship.inventory || null;
        let crystalCount = inventory ? chargedUnitCount( inventory ) : 0;
        let drainSlot = inventory ? findDrainSlot( inventory ) : -1;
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

        for ( i = 0; i < hud.powerSegments.length; i++ ) {
            hud.powerSegments[ i ].classList.toggle( 'on', i < powerLit );
        }

        hud.capacitorPctElement.textContent = chargePct + '%';
        hud.powerPctElement.textContent = powerPct + '%';
        hud.capacitorTrend.classList.remove( 'up', 'down', 'steady' );
        hud.capacitorTrend.classList.add( trend );
        hud.capacitorElement.classList.toggle( 'draining', trend === 'down' );
        hud.capacitorElement.classList.toggle( 'charging', trend === 'up' );
        hud.capacitorElement.classList.toggle( 'empty', charge <= 0 );
        hud.capacitorElement.classList.toggle(
            'low-power',
            typeof ship.isLowPower === 'function' && ship.isLowPower()
        );
        hud.pwrRow.classList.toggle( 'in-use', powerInUse );
        hud.crystalCountElement.textContent = String( crystalCount );
        if ( hud.crystalIcon ) {
            hud.crystalIcon.src = crystalCount > 0 ? CRYSTAL_ICON_CHARGED : CRYSTAL_ICON_EMPTY;
        }
        hud.afterburnerLamp.classList.toggle( 'on', afterburning );
        hud.syncAfterburnerControls( ship );
    }

    /**
     * Show a short combat toast. Higher priority replaces lower.
     * Priorities: diverted(3) > intercepted(2) > deployed(1)
     */
    showCombatFeedback( message, priority, durationMs, now ) {
        if ( ! this.combatFeedbackElement ) {
            return;
        }
        if ( now < this.combatFeedbackUntil && priority < this.combatFeedbackPriority ) {
            return;
        }
        this.combatFeedbackElement.textContent = message;
        this.combatFeedbackElement.hidden = false;
        this.combatFeedbackElement.dataset.kind = message;
        this.combatFeedbackUntil = now + durationMs;
        this.combatFeedbackPriority = priority;
    }

    /**
     * True when a combat event name refers to the local player craft.
     */
    isLocalPlayerCombatName( name ) {
        if ( ! name ) {
            return false;
        }
        return combatantDisplayName( this.getPlayerMesh() ) === String( name );
    }

    /**
     * HUD toasts are player-facing; the combat log still records every event.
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

    consumeCombatEvents( now ) {
        const events = drainCombatEvents();
        appendCombatEventsToLog( events );

        if (
            events.length > 0
            && l.config
            && l.config.settings
            && l.config.settings.debugCombat
        ) {
            console.debug( '[combat:events]', events.map( ( event ) => ( {
                type: event.type,
                payload: event.payload,
            } ) ) );
        }

        for ( let i = 0; i < events.length; i++ ) {
            const event = events[ i ];
            if ( ! this.eventConcernsLocalPlayer( event ) ) {
                continue;
            }
            if ( event.type === 'missile_diverted' ) {
                this.showCombatFeedback( 'MISSILE DIVERTED', 3, 1800, now );
            }
            else if ( event.type === 'decoy_intercepted' ) {
                this.showCombatFeedback( 'DECOY HIT', 2, 1400, now );
            }
            else if ( event.type === 'countermeasure_deployed' ) {
                const diverted = event.payload && event.payload.diverted
                    ? Number( event.payload.diverted )
                    : 0;
                // Only announce deploy when nothing was diverted — otherwise DIVERTED wins.
                if ( diverted <= 0 ) {
                    this.showCombatFeedback( 'COUNTERMEASURE DEPLOYED', 1, 1200, now );
                }
            }
        }

        if ( this.combatFeedbackElement && now >= this.combatFeedbackUntil ) {
            this.combatFeedbackElement.hidden = true;
            this.combatFeedbackPriority = 0;
        }
    }

    /**
     * Inbound banner on the animation loop (time-sensitive).
     */
    syncInboundWarning( now ) {
        const playerMesh = this.getPlayerMesh();
        const active = ( l.scenograph.objects
            && l.scenograph.objects.projectiles
            && l.scenograph.objects.projectiles.missile
            && l.scenograph.objects.projectiles.missile.active )
            ? l.scenograph.objects.projectiles.missile.active
            : [];
        const inbound = missilesTargetingCached( playerMesh, active, now );

        if ( this.missileWarningElement ) {
            this.missileWarningElement.hidden = inbound.length === 0;
            this.missileWarningElement.classList.toggle( 'active', inbound.length > 0 );
        }

        if (
            l.config
            && l.config.settings
            && l.config.settings.debugCombat
            && inbound.length > 0
        ) {
            const sample = inbound[ 0 ].userData.object;
            if ( sample && ( ! this._lastCombatDebugAt || now - this._lastCombatDebugAt > 500 ) ) {
                this._lastCombatDebugAt = now;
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

    /**
     * Countermeasure charge / cooldown readout (UI timer).
     */
    syncCountermeasureStatus() {
        const playerMesh = this.getPlayerMesh();
        const actor = playerMesh && playerMesh.userData && playerMesh.userData.actor;
        if ( ! this.countermeasuresElement || ! actor || ! actor.countermeasures ) {
            return;
        }

        const now = ( l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : Date.now();
        const cm = actor.countermeasures;
        if ( this.cmChargesElement ) {
            this.cmChargesElement.textContent = String( cm.charges );
        }

        const remaining = cm.cooldownRemaining( now );
        const cooling = remaining > 0;
        this.countermeasuresElement.classList.toggle( 'empty', cm.charges <= 0 );
        this.countermeasuresElement.classList.toggle( 'cooling', cooling );
        if ( this.cmCooldownElement ) {
            if ( cooling ) {
                const ratio = Math.max( 0, Math.min( 1, remaining / cm.config.cooldownMs ) );
                this.cmCooldownElement.style.transform = 'scaleX(' + ratio + ')';
            }
            else {
                this.cmCooldownElement.style.transform = 'scaleX(0)';
            }
        }
    }

    /**
     * Converts velocity on a per frame basis to per second using FPS.
     */
    frameToSecond( metersPerFrame ) {
        let metersPerSecond = metersPerFrame * l.current_scene.stats.fps;
        metersPerSecond = Math.round( metersPerSecond * 100 ) / 100;
        return metersPerSecond;
    }

}
