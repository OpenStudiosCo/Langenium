/***
 * @name            SensorsBlips
 * @description     Contact discovery, structure ghosts, and chart blips
 * @namespace       l.scenograph.overlays.sensors.blips
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import {
    STRUCTURE_CONTACT_CLASSES,
} from '@/helpers/combat.js';
import {
    WORLD_SCALE,
    PLAYER_MARKER_ID,
    COLOUR_PLAYER,
    COLOUR_STRUCTURE,
} from '@/scenograph/overlays/sensors/constants.js';
import * as THREE from 'three';

export default class SensorsBlips {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
    }


    getScannerTargets() {
        const playerMesh = this.sensors.format.getPlayerMesh();
        const scanners = playerMesh
            && playerMesh.userData
            && playerMesh.userData.actor
            && playerMesh.userData.actor.scanners;
        return scanners && scanners.targets ? scanners.targets : [];
    }


    isStructureMesh( mesh ) {
        if ( ! mesh || ! mesh.userData ) {
            return false;
        }
        return STRUCTURE_CONTACT_CLASSES.has( mesh.userData.objectClass );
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
        const waterY = this.sensors.format.getWaterSurfaceY();
        mesh.getWorldPosition( this.sensors._worldPos );
        if ( typeof mesh.userData.sensorsWellTopOffset !== 'number' ) {
            mesh.updateWorldMatrix( true, true );
            this.sensors._box.setFromObject( mesh );
            mesh.userData.sensorsWellTopOffset = this.sensors._box.max.y - this.sensors._worldPos.y;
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
        sourceMesh.getWorldScale( this.sensors._worldScaleVec );
        const avgWorld = (
            Math.abs( this.sensors._worldScaleVec.x )
            + Math.abs( this.sensors._worldScaleVec.y )
            + Math.abs( this.sensors._worldScaleVec.z )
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
     * Scanner contacts plus scene structures / craft registries for a full chart.
     * The player is charted only as the centre marker — never as a second contact.
     */
    getSensorContacts() {
        const contacts = [];
        const seen = {};
        const targets = this.getScannerTargets();
        const playerMesh = this.sensors.format.getPlayerMesh();
        const playerUuid = playerMesh ? playerMesh.uuid : null;

        const addContact = ( mesh ) => {
            if ( ! mesh || seen[ mesh.uuid ] ) {
                return;
            }
            // Own ship already has the centre aircraft icon.
            if ( playerUuid && mesh.uuid === playerUuid ) {
                return;
            }
            seen[ mesh.uuid ] = true;
            contacts.push( mesh );
        };

        for ( let i = 0; i < targets.length; i++ ) {
            addContact( targets[ i ] && targets[ i ].mesh );
        }

        const scene = l.current_scene && l.current_scene.scene;
        if ( scene && scene.children ) {
            for ( let i = 0; i < scene.children.length; i++ ) {
                const child = scene.children[ i ];
                if ( this.isStructureMesh( child ) ) {
                    addContact( child );
                }
                // Targetable craft on the scene root (pirates, cargo, …).
                else if ( child.userData && child.userData.targetable ) {
                    addContact( child );
                }
            }
        }

        const addInstances = ( instances ) => {
            if ( ! instances ) {
                return;
            }
            for ( let i = 0; i < instances.length; i++ ) {
                addContact( instances[ i ] );
            }
        };

        const structures = l.scenograph.objects && l.scenograph.objects.structures;
        if ( structures ) {
            addInstances( structures.refinery && structures.refinery.instances );
            addInstances( structures.extractor && structures.extractor.instances );
        }

        const vehicles = l.scenograph.objects && l.scenograph.objects.vehicles;
        if ( vehicles ) {
            addInstances( vehicles.raven && vehicles.raven.instances );
            addInstances( vehicles.cargoShip && vehicles.cargoShip.instances );
        }

        return contacts;
    }


    applyGhostMaterials( root, colour, opacity ) {
        root.traverse( ( child ) => {
            if ( ! child.isMesh ) {
                return;
            }
            child.material = new THREE.MeshBasicMaterial( {
                color: colour,
                transparent: true,
                opacity: opacity,
                depthWrite: false,
            } );
            child.userData.sensorsOwnedMaterial = true;
            child.castShadow = false;
            child.receiveShadow = false;
        } );
    }


    tintGhostMaterials( root, colour, opacity ) {
        root.traverse( ( child ) => {
            if ( ! child.isMesh || ! child.material || ! child.userData.sensorsOwnedMaterial ) {
                return;
            }
            child.material.color.setHex( colour );
            child.material.opacity = opacity;
        } );
    }


    ensureBlip( uuid, sourceMesh, colour ) {
        let blip = this.sensors.blips[ uuid ];
        const wantsStructure = this.isStructureMesh( sourceMesh );

        if ( blip && !! blip.userData.isStructureGhost !== wantsStructure ) {
            this.removeBlip( uuid );
            blip = null;
        }

        // Craft icons are DOM overlays; replace any leftover 3D icon meshes/sprites.
        if (
            blip
            && ! wantsStructure
            && ( blip.isMesh || blip.isSprite )
        ) {
            this.removeBlip( uuid );
            blip = null;
        }

        if ( blip ) {
            if ( blip.userData.isStructureGhost ) {
                // Ghosts stay pale; hostility is shown on the DOM icon / table.
                this.tintGhostMaterials( blip, COLOUR_STRUCTURE, 0.78 );
                // Drop any legacy 3D icon sprite attached to the ghost.
                if ( blip.userData.iconSprite ) {
                    this.sensors.blipRoot.remove( blip.userData.iconSprite );
                    if ( blip.userData.iconSprite.material ) {
                        blip.userData.iconSprite.material.dispose();
                    }
                    blip.userData.iconSprite = null;
                }
            }
            return blip;
        }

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

        this.sensors.blipRoot.add( blip );
        this.sensors.blips[ uuid ] = blip;
        return blip;
    }


    disposeObject3D( root ) {
        root.traverse( ( child ) => {
            if ( child.geometry && child.geometry.dispose ) {
                // Sphere blips own their geometry; structure ghosts share source buffers — only dispose spheres.
                if ( ! root.userData.isStructureGhost ) {
                    child.geometry.dispose();
                }
            }
            if ( child.material ) {
                if ( child.userData.sensorsOwnedMaterial || ! root.userData.isStructureGhost ) {
                    if ( Array.isArray( child.material ) ) {
                        child.material.forEach( ( material ) => material.dispose && material.dispose() );
                    }
                    else if ( child.material.dispose ) {
                        child.material.dispose();
                    }
                }
            }
        } );
    }


    removeBlip( uuid ) {
        const blip = this.sensors.blips[ uuid ];
        if ( ! blip ) {
            return;
        }
        if ( blip.userData.iconSprite ) {
            this.sensors.blipRoot.remove( blip.userData.iconSprite );
            if ( blip.userData.iconSprite.material ) {
                blip.userData.iconSprite.material.dispose();
            }
            blip.userData.iconSprite = null;
        }
        this.sensors.domMarkers.removeDomMarker( uuid );
        this.sensors.blipRoot.remove( blip );
        this.disposeObject3D( blip );
        delete this.sensors.blips[ uuid ];
    }


    syncBlips() {
        const playerMesh = this.sensors.format.getPlayerMesh();
        if ( ! playerMesh ) {
            return;
        }

        const playerObject = playerMesh.userData && playerMesh.userData.object;
        const contacts = this.getSensorContacts();
        const seen = {};
        const seaLevel = this.sensors.format.getWaterSurfaceY();

        playerMesh.getWorldPosition( this.sensors._playerWorld );
        // Player rides above the chart plane by true altitude (sea-relative).
        const playerChartY = ( this.sensors._playerWorld.y - seaLevel ) * WORLD_SCALE;
        if ( this.sensors.playerBlip ) {
            this.sensors.playerBlip.position.set( 0, playerChartY, 0 );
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
            mesh.getWorldQuaternion( this.sensors._worldQuat );

            const displayRootY = isWell
                ? this.getWellDisplayRootY( mesh )
                : this.sensors._worldPos.y;
            const surfaceY = isWell ? seaLevel : this.sensors._worldPos.y;

            // Miniature chart: XZ relative to the player, Y relative to sea level
            // (not player altitude — otherwise high flight piles the map far below).
            this.sensors._offset.set(
                ( this.sensors._worldPos.x - this.sensors._playerWorld.x ) * WORLD_SCALE,
                ( displayRootY - seaLevel ) * WORLD_SCALE,
                ( this.sensors._worldPos.z - this.sensors._playerWorld.z ) * WORLD_SCALE
            );

            // True radial placement — never soft-clamp onto the rim (that stacked
            // distant same-bearing contacts on top of each other). Contacts beyond
            // GRID_RADIUS stay outside the degree ring as an honest miniature.

            const object = mesh.userData && mesh.userData.object;
            const selected = uuid === this.sensors.selectedUuid;
            // Standing colour only — selection is shown via marker size / table state.
            const colour = this.sensors.format.blipColour( playerObject, object );
            const blip = this.ensureBlip( uuid, mesh, colour );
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
                this.sensors._offset.x,
                isWell
                    ? ( surfaceY - seaLevel ) * WORLD_SCALE
                    : this.sensors._offset.y,
                this.sensors._offset.z
            );

            let markerY = this.sensors._offset.y;
            if ( blip.userData.isStructureGhost ) {
                blip.position.copy( this.sensors._offset );
                blip.quaternion.copy( this.sensors._worldQuat );
                // True map scale — same WORLD_SCALE as positions.
                const ghostScale = this.resolveStructureGhostScale( mesh, blip );
                blip.scale.copy( mesh.scale ).multiplyScalar( ghostScale );

                mesh.updateWorldMatrix( true, true );
                this.sensors._box.setFromObject( mesh );
                const topY = ( this.sensors._box.max.y - seaLevel ) * WORLD_SCALE;
                markerY = Math.max( this.sensors._offset.y, topY ) + 0.8;
            }
            else {
                blip.position.copy( this.sensors._offset );
                markerY = this.sensors._offset.y + 0.8;
            }

            const marker = this.sensors.domMarkers.ensureDomMarker(
                uuid,
                this.sensors.domMarkers.iconNameForMesh( mesh ),
                colour,
                { selected }
            );
            if ( marker ) {
                marker.chartPosition.set( this.sensors._offset.x, markerY, this.sensors._offset.z );
            }
        }

        const uuids = Object.keys( this.sensors.blips );
        for ( let i = 0; i < uuids.length; i++ ) {
            const uuid = uuids[ i ];
            if ( ! seen[ uuid ] ) {
                if ( this.sensors.selectedUuid === uuid ) {
                    this.sensors.selection.clearSelection();
                }
                this.removeBlip( uuid );
            }
        }

        if ( this.sensors.selectedUuid && this.sensors.selectedMesh ) {
            this.sensors.selection.syncPanel();
            const selectedBlip = this.sensors.blips[ this.sensors.selectedUuid ];
            this.sensors.rangeGuide.syncSelectionGuide( selectedBlip );
        }
        else if ( this.sensors.selectionGuide ) {
            this.sensors.selectionGuide.visible = false;
            this.sensors.rangeGuide.clearDistanceNubs();
            this.sensors.rangeGuide.hideDistanceLabels();
        }

        this.sensors.domMarkers.syncDomMarkers();
    }

}
