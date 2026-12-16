/***
 * @name            SensorsSelection
 * @description     Sensors pick, selection panel, and visual lock
 * @namespace       l.scenograph.overlays.sensors.selection
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';

/**
 * Vendor libs and base class.
 */
import * as THREE from 'three';

export default class SensorsSelection {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;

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

        // Craft / type icons are DOM overlays; only structure ghosts are pickable here.
        const blipMeshes = [];
        const blipUuids = Object.keys( this.sensors.blips );
        for ( let i = 0; i < blipUuids.length; i++ ) {
            const entry = this.sensors.blips[ blipUuids[ i ] ];
            if ( entry.userData && entry.userData.isStructureGhost ) {
                blipMeshes.push( entry );
            }
        }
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

        this.sensors.selectedUuid = blip.userData.targetUuid;
        this.sensors.selectedMesh = blip.userData.mesh;
        this.syncPanel();
        this.sensors.contactBlips.syncBlips();
        this.sensors.domMarkers.syncDomMarkers();
    }


    clearSelection() {
        this.sensors.selectedUuid = null;
        this.sensors.selectedMesh = null;
        this.sensors.rangeGuide.hideSelectionGuide();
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

        if ( lockedMesh && this.sensors.blips[ lockedMesh.uuid ] ) {
            this.selectBlip( this.sensors.blips[ lockedMesh.uuid ] );
            return;
        }

        if ( this.sensors.selectedUuid && this.sensors.blips[ this.sensors.selectedUuid ] ) {
            this.selectBlip( this.sensors.blips[ this.sensors.selectedUuid ] );
            return;
        }

        // Prior selection left the contact set; drop the stale panel state.
        if ( this.sensors.selectedUuid && ! this.sensors.blips[ this.sensors.selectedUuid ] ) {
            this.clearSelection();
        }
    }

    /**
     * True when the sensors selection is the active camera visual lock.
     */
    isSelectedVisuallyLocked() {
        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( ! player || ! player.visualLockTarget || ! this.sensors.selectedMesh ) {
            return false;
        }
        return player.visualLockTarget.uuid === this.sensors.selectedMesh.uuid;
    }


    syncPanel() {
        if ( ! this.panel || ! this.sensors.selectedMesh ) {
            return;
        }

        const playerMesh = this.sensors.format.getPlayerMesh();
        const playerObject = playerMesh
            && playerMesh.userData
            && playerMesh.userData.object;
        const targetObject = this.sensors.selectedMesh.userData
            && this.sensors.selectedMesh.userData.object;
        let distance = 0;
        if ( playerMesh ) {
            this.sensors.selectedMesh.getWorldPosition( this.sensors._worldPos );
            playerMesh.getWorldPosition( this.sensors._playerWorld );
            if ( this.sensors.contactBlips.isWellMesh( this.sensors.selectedMesh ) ) {
                this.sensors._lineStart.set(
                    this.sensors._worldPos.x,
                    this.sensors.format.getWaterSurfaceY(),
                    this.sensors._worldPos.z
                );
                distance = this.sensors._lineStart.distanceTo( this.sensors._playerWorld );
            }
            else {
                distance = this.sensors._worldPos.distanceTo( this.sensors._playerWorld );
            }
        }

        const faction = this.sensors.format.factionLabel( playerObject, targetObject );
        const colour = this.sensors.format.blipColour( playerObject, targetObject );
        const alreadyLocked = this.isSelectedVisuallyLocked();

        this.panel.hidden = false;
        if ( this.nameElement ) {
            this.nameElement.textContent = this.sensors.format.displayName( this.sensors.selectedMesh );
        }
        if ( this.factionElement ) {
            this.factionElement.textContent = faction;
            this.factionElement.style.color = this.sensors.domMarkers.colourCss( colour );
        }
        if ( this.distanceElement ) {
            this.distanceElement.textContent = this.sensors.format.formatDistance( distance );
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
        if ( ! sensors.selectedUuid || ! sensors.selectedMesh ) {
            return;
        }

        sensors.selection.syncPanel();
    }


    lockSelected() {
        if ( ! this.sensors.selectedMesh ) {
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

        player.setVisualLock( this.sensors.selectedMesh );
        this.sensors.close();
    }

}
