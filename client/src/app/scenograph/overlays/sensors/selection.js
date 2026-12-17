/***
 * @name            SensorsSelection
 * @description     Sensors pick, selection panel, and visual lock
 * @namespace       l.scenograph.overlays.sensors.selection
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import {
    contactDisplayName,
    factionColour,
    factionRelativeTo,
    formatCombatDistance,
    getPlayerMesh,
    getWaterSurfaceY,
} from '@/helpers/combat.js';

/**
 * Vendor libs and base class.
 */
import * as THREE from 'three';

export default class SensorsSelection {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;

        // Kept across close so reopening can restore the distance guide.
        this.selectedUuid = null;
        this.selectedMesh = null;

        // Selection panel chrome.
        const container = sensors.container;
        this.panel = container
            ? container.querySelector( '[data-sensors-panel]' )
            : null;
        this.nameElement = container
            ? container.querySelector( '[data-sensors-name]' )
            : null;
        this.factionElement = container
            ? container.querySelector( '[data-sensors-faction]' )
            : null;
        this.distanceElement = container
            ? container.querySelector( '[data-sensors-distance]' )
            : null;
        this.lockButton = container
            ? container.querySelector( '[data-action="lock-sensors-target"]' )
            : null;

        // Scratch objects reused while picking.
        this._pointer = new THREE.Vector2();
        this._raycaster = new THREE.Raycaster();
    }


    pickAt( clientX, clientY ) {
        if ( ! this.sensors.scene.canvas ) {
            return;
        }

        const rect = this.sensors.scene.canvas.getBoundingClientRect();
        if ( rect.width <= 0 || rect.height <= 0 ) {
            return;
        }

        this._pointer.x = ( ( clientX - rect.left ) / rect.width ) * 2 - 1;
        this._pointer.y = -( ( clientY - rect.top ) / rect.height ) * 2 + 1;
        this._raycaster.setFromCamera( this._pointer, this.sensors.scene.camera );

        // Craft / type icons are DOM overlays; only structure ghosts are pickable here,
        // and only those shown (the raycaster does not skip hidden objects itself).
        const blipMeshes = [];
        this.sensors.contactBlips.forEachBlip( ( entry ) => {
            if ( entry.visible && entry.userData && entry.userData.isStructureGhost ) {
                blipMeshes.push( entry );
            }
        } );
        const hits = this._raycaster.intersectObjects( blipMeshes, true );
        if ( ! hits.length ) {
            this.clearSelection();
            return;
        }

        let hitObject = hits[ 0 ].object;
        while ( hitObject && ! hitObject.userData.sensorsBlip && hitObject.parent ) {
            hitObject = hitObject.parent;
        }
        this.selectBlip( hitObject );
    }


    selectBlip( blip ) {
        if ( ! blip || ! blip.userData || ! blip.userData.mesh ) {
            this.clearSelection();
            return;
        }

        this.selectedUuid = blip.userData.targetUuid;
        this.selectedMesh = blip.userData.mesh;
        this.syncPanel();
        this.sensors.contactBlips.syncBlips();
        this.sensors.domMarkers.syncDomMarkers();
    }


    clearSelection() {
        this.selectedUuid = null;
        this.selectedMesh = null;
        this.sensors.selectionGuide.hideSelectionGuide();
        if ( this.panel ) {
            this.panel.hidden = true;
        }
        if ( this.lockButton ) {
            this.lockButton.disabled = true;
            this.lockButton.textContent = 'Lock';
            this.lockButton.setAttribute( 'aria-label', 'Lock sensors target' );
        }
        if ( this.nameElement ) {
            this.nameElement.textContent = '—';
        }
        if ( this.factionElement ) {
            this.factionElement.textContent = '—';
            this.factionElement.style.color = '';
        }
        if ( this.distanceElement ) {
            this.distanceElement.textContent = '—';
        }
    }

    /**
     * Reopen with the visual lock (preferred) or the prior sensors selection.
     */
    restoreSelectionOnOpen() {
        const player = l.scenograph.actors && l.scenograph.actors.player;
        const lockedMesh = player && player.visualLockTarget
            ? player.visualLockTarget
            : null;

        if ( lockedMesh && this.sensors.contactBlips.getBlip( lockedMesh.uuid ) ) {
            this.selectBlip( this.sensors.contactBlips.getBlip( lockedMesh.uuid ) );
            return;
        }

        if ( this.selectedUuid && this.sensors.contactBlips.getBlip( this.selectedUuid ) ) {
            this.selectBlip( this.sensors.contactBlips.getBlip( this.selectedUuid ) );
            return;
        }

        // Prior selection left the contact set; drop the stale panel state.
        if ( this.selectedUuid && ! this.sensors.contactBlips.getBlip( this.selectedUuid ) ) {
            this.clearSelection();
        }
    }

    /**
     * True when the sensors selection is the active camera visual lock.
     */
    isSelectedVisuallyLocked() {
        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( ! player || ! player.visualLockTarget || ! this.selectedMesh ) {
            return false;
        }
        return player.visualLockTarget.uuid === this.selectedMesh.uuid;
    }


    syncPanel() {
        if ( ! this.panel || ! this.selectedMesh ) {
            return;
        }

        const playerMesh = getPlayerMesh();
        const playerObject = playerMesh
            && playerMesh.userData
            && playerMesh.userData.object;
        const targetObject = this.selectedMesh.userData
            && this.selectedMesh.userData.object;
        let distance = 0;
        if ( playerMesh ) {
            this.selectedMesh.getWorldPosition( this.sensors._worldPos );
            playerMesh.getWorldPosition( this.sensors._playerWorld );
            if ( this.sensors.contactBlips.isWellMesh( this.selectedMesh ) ) {
                this.sensors._lineStart.set(
                    this.sensors._worldPos.x,
                    getWaterSurfaceY(),
                    this.sensors._worldPos.z
                );
                distance = this.sensors._lineStart.distanceTo( this.sensors._playerWorld );
            }
            else {
                distance = this.sensors._worldPos.distanceTo( this.sensors._playerWorld );
            }
        }

        const faction = factionRelativeTo( playerObject, targetObject );
        const colour = factionColour( playerObject, targetObject );
        const alreadyLocked = this.isSelectedVisuallyLocked();

        this.panel.hidden = false;
        if ( this.nameElement ) {
            this.nameElement.textContent = contactDisplayName( this.selectedMesh );
        }
        if ( this.factionElement ) {
            this.factionElement.textContent = faction;
            this.factionElement.style.color = this.sensors.domMarkers.colourCss( colour );
        }
        if ( this.distanceElement ) {
            this.distanceElement.textContent = formatCombatDistance( distance );
        }
        if ( this.lockButton ) {
            this.lockButton.disabled = false;
            this.lockButton.textContent = alreadyLocked ? 'Release target' : 'Lock';
            this.lockButton.setAttribute(
                'aria-label',
                alreadyLocked ? 'Release visual lock' : 'Lock sensors target'
            );
        }
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * @method update
     * @memberof SensorsSelection
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }
        if ( ! sensors.selection.selectedUuid || ! sensors.selection.selectedMesh ) {
            return;
        }

        sensors.selection.syncPanel();
    }


    lockSelected() {
        if ( ! this.selectedMesh ) {
            return;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( ! player ) {
            return;
        }

        // Same contact as the active visual lock — release instead of re-locking.
        if ( this.isSelectedVisuallyLocked() ) {
            if ( typeof player.clearVisualLock === 'function' ) {
                player.clearVisualLock();
            }
            this.syncPanel();
            return;
        }

        if ( typeof player.setVisualLock !== 'function' ) {
            return;
        }

        player.setVisualLock( this.selectedMesh );
        this.sensors.close();
    }

}
