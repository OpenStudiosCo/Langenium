/***
 * @name            SensorsContactBlips
 * @description     Structure ghosts and chart blip presentation
 * @namespace       l.scenograph.overlays.sensors.contactBlips
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import {
    factionColour,
    getPlayerMesh,
    getWaterSurfaceY,
} from '@/helpers/combat.js';
import {
    WORLD_SCALE,
    PLAYER_MARKER_ID,
    COLOUR_PLAYER,
    COLOUR_STRUCTURE,
} from '@/scenograph/overlays/sensors/constants.js';
import { createGhostMaterial } from '@/scenograph/overlays/sensors/ghost_material.js';
import * as THREE from 'three';

export default class SensorsContactBlips {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;

        // Chart anchors keyed by source mesh uuid; other subsystems read
        // them through getBlip / forEachBlip.
        this.blips = {};

        // Scratch objects reused while syncing blips.
        this._worldScaleVec = new THREE.Vector3();
        this._extentSize = new THREE.Vector3();
        this._offset = new THREE.Vector3();
        this._worldQuat = new THREE.Quaternion();
        this._box = new THREE.Box3();
    }

    /**
     * Ocean wells sit far below the surface in the world; sensors places their
     * mouth on the water while the shaft still reads below the plane.
     */
    isWellMesh( mesh ) {
        return !!(
            mesh
            && mesh.userData
            && mesh.userData.objectClass === 'extractors'
        );
    }

    /**
     * World Y for a well's sensors ghost root so the shaft mouth sits on the water.
     */
    getWellDisplayRootY( mesh ) {
        const waterY = getWaterSurfaceY();
        mesh.getWorldPosition( this.sensors._worldPos );
        if ( typeof mesh.userData.sensorsWellTopOffset !== 'number' ) {
            mesh.updateWorldMatrix( true, true );
            this._box.setFromObject( mesh );
            mesh.userData.sensorsWellTopOffset = this._box.max.y - this.sensors._worldPos.y;
        }
        return waterY - mesh.userData.sensorsWellTopOffset;
    }

    /**
     * Root scale so structure ghosts match contact positions (true WORLD_SCALE).
     * Compensates when the source mesh inherits parent world scale the clone lacks.
     */
    resolveStructureGhostScale( sourceMesh, blip ) {
        if ( typeof blip.userData.sensorsGhostScale === 'number' ) {
            return blip.userData.sensorsGhostScale;
        }

        sourceMesh.updateWorldMatrix( true, false );
        sourceMesh.getWorldScale( this._worldScaleVec );
        const avgWorld = (
            Math.abs( this._worldScaleVec.x )
            + Math.abs( this._worldScaleVec.y )
            + Math.abs( this._worldScaleVec.z )
        ) / 3 || 1;
        const avgLocal = (
            Math.abs( sourceMesh.scale.x )
            + Math.abs( sourceMesh.scale.y )
            + Math.abs( sourceMesh.scale.z )
        ) / 3 || 1;

        const ghostScale = WORLD_SCALE * ( avgWorld / avgLocal );
        blip.userData.sensorsGhostScale = ghostScale;
        return ghostScale;
    }

    /**
     * One noise material per ghost, shared by its meshes so a single set of
     * uniforms drives the whole structure. It reacts to the scanner pulse.
     */
    applyGhostMaterials( root, colour, opacity ) {
        const material = createGhostMaterial( colour, opacity, this.sensors.scannerPulse.uniforms );
        root.userData.sensorsGhostMaterial = material;

        root.traverse( ( child ) => {
            if ( ! child.isMesh ) {
                return;
            }
            child.material = material;
            child.castShadow = false;
            child.receiveShadow = false;
        } );
    }


    ensureBlip( uuid, sourceMesh ) {
        let blip = this.blips[ uuid ];
        if ( blip ) {
            return blip;
        }

        const wantsStructure = this.sensors.contactSource.isStructureMesh( sourceMesh );
        if ( wantsStructure ) {
            blip = sourceMesh.clone( true );
            blip.userData = {
                sensorsBlip: true,
                isStructureGhost: true,
                targetUuid: uuid,
            };
            this.applyGhostMaterials( blip, COLOUR_STRUCTURE, 0.78 );
            // Drop non-mesh helpers that came along with the clone.
            const removeList = [];
            blip.traverse( ( child ) => {
                if ( child.isLight || child.isCamera || child.isLine || child.isSprite ) {
                    removeList.push( child );
                }
            } );
            for ( let i = 0; i < removeList.length; i++ ) {
                if ( removeList[ i ].parent ) {
                    removeList[ i ].parent.remove( removeList[ i ] );
                }
            }
        }
        else {
            // Invisible chart anchor — visible mark is a DOM overlay icon.
            blip = new THREE.Object3D();
            blip.userData.sensorsBlip = true;
            blip.userData.isStructureGhost = false;
            blip.userData.isIconBlip = true;
            blip.userData.targetUuid = uuid;
        }

        this.sensors.scene.blipRoot.add( blip );
        this.blips[ uuid ] = blip;
        return blip;
    }


    /**
     * Structure ghosts share source geometry; only the ghost material is ours to dispose.
     */
    disposeObject3D( root ) {
        const ghostMaterial = root.userData.sensorsGhostMaterial;
        if ( ghostMaterial ) {
            ghostMaterial.dispose();
        }
    }


    removeBlip( uuid ) {
        const blip = this.blips[ uuid ];
        if ( ! blip ) {
            return;
        }
        this.sensors.domMarkers.removeDomMarker( uuid );
        this.sensors.scene.blipRoot.remove( blip );
        this.disposeObject3D( blip );
        delete this.blips[ uuid ];
    }

    getBlip( uuid ) {
        return this.blips[ uuid ];
    }

    /**
     * Visit each blip; safe to remove blips from the callback.
     */
    forEachBlip( callback ) {
        const uuids = Object.keys( this.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            const blip = this.blips[ uuids[ i ] ];
            if ( blip ) {
                callback( blip, uuids[ i ] );
            }
        }
    }

    removeAllBlips() {
        this.forEachBlip( ( blip, uuid ) => this.removeBlip( uuid ) );
    }

    /**
     * Drop cached ghost layout so WORLD_SCALE changes take effect immediately.
     */
    resetGhostLayout() {
        this.forEachBlip( ( blip ) => {
            delete blip.userData.sensorsGhostScale;
            delete blip.userData.sensorsGhostTopOffset;
            delete blip.userData.sensorsGhostExtent;
        } );
    }

    /**
     * World-space height from mesh origin to AABB top, cached on the blip.
     * Caller must already have sourceMesh world position in sensors._worldPos.
     */
    resolveStructureGhostTopOffset( sourceMesh, blip ) {
        if ( typeof blip.userData.sensorsGhostTopOffset === 'number' ) {
            return blip.userData.sensorsGhostTopOffset;
        }

        sourceMesh.updateWorldMatrix( true, true );
        this._box.setFromObject( sourceMesh );
        const topOffset = this._box.max.y - this.sensors._worldPos.y;
        blip.userData.sensorsGhostTopOffset = topOffset;
        return topOffset;
    }

    /**
     * Longest side of the ghost's bounding box in chart units, cached on the blip.
     * The ghost material scales its noise grain by it.
     */
    resolveStructureGhostExtent( sourceMesh, blip ) {
        if ( typeof blip.userData.sensorsGhostExtent === 'number' ) {
            return blip.userData.sensorsGhostExtent;
        }

        sourceMesh.updateWorldMatrix( true, true );
        this._box.setFromObject( sourceMesh );
        this._box.getSize( this._extentSize );
        const longestSide = Math.max( this._extentSize.x, this._extentSize.y, this._extentSize.z );
        const extent = longestSide * WORLD_SCALE;
        blip.userData.sensorsGhostExtent = extent;
        return extent;
    }

    /**
     * Keep the ghost material aware of where the ghost sits and how big it is.
     */
    syncGhostMaterial( blip, extent ) {
        const uniforms = blip.userData.sensorsGhostMaterial.uniforms;
        uniforms.extent.value = extent;
        uniforms.origin.value.copy( blip.position );
    }


    syncBlips() {
        const playerMesh = getPlayerMesh();
        if ( ! playerMesh ) {
            return;
        }

        const playerObject = playerMesh.userData && playerMesh.userData.object;
        const contacts = this.sensors.contactSource.getSensorContacts();
        const seen = {};
        const seaLevel = getWaterSurfaceY();

        playerMesh.getWorldPosition( this.sensors._playerWorld );
        // Player rides above the chart plane by true altitude (sea-relative).
        const playerChartY = ( this.sensors._playerWorld.y - seaLevel ) * WORLD_SCALE;
        if ( this.sensors.chart.playerBlip ) {
            this.sensors.chart.playerBlip.position.set( 0, playerChartY, 0 );
        }
        const playerMarker = this.sensors.domMarkers.ensureDomMarker(
            PLAYER_MARKER_ID,
            'aircraft',
            COLOUR_PLAYER,
            { isPlayer: true }
        );
        if ( playerMarker ) {
            playerMarker.chartPosition.set( 0, playerChartY, 0 );
        }

        for ( let i = 0; i < contacts.length; i++ ) {
            const mesh = contacts[ i ];
            if ( ! mesh ) {
                continue;
            }

            const uuid = mesh.uuid;
            seen[ uuid ] = true;

            const isWell = this.isWellMesh( mesh );
            mesh.getWorldPosition( this.sensors._worldPos );
            mesh.getWorldQuaternion( this._worldQuat );

            const displayRootY = isWell
                ? this.getWellDisplayRootY( mesh )
                : this.sensors._worldPos.y;
            const surfaceY = isWell ? seaLevel : this.sensors._worldPos.y;

            // Miniature chart: XZ relative to the player, Y relative to sea level
            // (not player altitude — otherwise high flight piles the map far below).
            this._offset.set(
                ( this.sensors._worldPos.x - this.sensors._playerWorld.x ) * WORLD_SCALE,
                ( displayRootY - seaLevel ) * WORLD_SCALE,
                ( this.sensors._worldPos.z - this.sensors._playerWorld.z ) * WORLD_SCALE
            );

            // True radial placement — never soft-clamp onto the rim (that stacked
            // distant same-bearing contacts on top of each other). Contacts beyond
            // GRID_RADIUS stay outside the degree ring as an honest miniature.

            const object = mesh.userData && mesh.userData.object;
            const selected = uuid === this.sensors.selection.selectedUuid;
            // Standing colour only — selection is shown via marker size / table state.
            const colour = factionColour( playerObject, object );
            const blip = this.ensureBlip( uuid, mesh );
            blip.userData.mesh = mesh;
            blip.visible = true;
            // Surface mark distance for wells (mouth on the water, not the shaft tip).
            this.sensors._lineStart.set( this.sensors._worldPos.x, surfaceY, this.sensors._worldPos.z );
            blip.userData.worldDistance = this.sensors._lineStart.distanceTo( this.sensors._playerWorld );
            if ( ! blip.userData.guidePosition ) {
                blip.userData.guidePosition = new THREE.Vector3();
            }
            // Selection stems aim at the water mouth for wells, blip origin otherwise.
            blip.userData.guidePosition.set(
                this._offset.x,
                isWell
                    ? ( surfaceY - seaLevel ) * WORLD_SCALE
                    : this._offset.y,
                this._offset.z
            );

            let markerY = this._offset.y;
            if ( blip.userData.isStructureGhost ) {
                blip.position.copy( this._offset );
                blip.quaternion.copy( this._worldQuat );
                // True map scale — same WORLD_SCALE as positions.
                const ghostScale = this.resolveStructureGhostScale( mesh, blip );
                blip.scale.copy( mesh.scale ).multiplyScalar( ghostScale );

                const topOffset = this.resolveStructureGhostTopOffset( mesh, blip );
                const topY = (
                    this.sensors._worldPos.y + topOffset - seaLevel
                ) * WORLD_SCALE;
                markerY = Math.max( this._offset.y, topY ) + 0.8;

                const extent = this.resolveStructureGhostExtent( mesh, blip );
                this.syncGhostMaterial( blip, extent );
                // Only structures within the pulse's sweep have been scanned.
                blip.visible = this.sensors.scannerPulse.covers( blip.position, extent );
            }
            else {
                // Craft have no 3D mesh; the marker sits on the contact itself.
                blip.position.copy( this._offset );
            }

            const marker = this.sensors.domMarkers.ensureDomMarker(
                uuid,
                this.sensors.domMarkers.iconNameForMesh( mesh ),
                colour,
                { selected }
            );
            if ( marker ) {
                marker.chartPosition.set( this._offset.x, markerY, this._offset.z );
            }
        }

        const uuids = Object.keys( this.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            const uuid = uuids[ i ];
            if ( ! seen[ uuid ] ) {
                if ( this.sensors.selection.selectedUuid === uuid ) {
                    this.sensors.selection.clearSelection();
                }
                this.removeBlip( uuid );
            }
        }

        if ( this.sensors.selection.selectedUuid && this.sensors.selection.selectedMesh ) {
            const selectedBlip = this.blips[ this.sensors.selection.selectedUuid ];
            this.sensors.selectionGuide.syncSelectionGuide( selectedBlip );
        }
        else {
            this.sensors.selectionGuide.hideSelectionGuide();
        }
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * @method animate
     * @memberof SensorsContactBlips
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open ) {
            return;
        }

        sensors.contactBlips.syncBlips();
    }

}
