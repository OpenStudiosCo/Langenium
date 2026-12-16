/***
 * @name            SensorsSelectionGuide
 * @description     Selection range stems, distance nubs, and labels
 * @namespace       l.scenograph.overlays.sensors.selectionGuide
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import {
    formatCombatDistance,
    getPlayerMesh,
    getWaterSurfaceY,
} from '@/helpers/combat.js';
import {
    DISTANCE_NUB_METRES,
    COLOUR_SELECTED,
} from '@/scenograph/overlays/sensors/constants.js';
import * as THREE from 'three';

export default class SensorsSelectionGuide {

    sensors;
    selectionGuide;
    selectionGroundGeom;
    selectionGroundLine;
    selectionVerticalGeom;
    selectionVerticalLine;
    selectionDiagonalGeom;
    selectionDiagonalLine;
    selectionPlanarLabel;
    selectionVerticalLabel;
    selectionDirectLabel;
    selectionNubs;
    _nubPool;

    constructor( sensors ) {
        this.sensors = sensors;

        // Scratch vectors reused while laying out the guide.
        this._groundPoint = new THREE.Vector3();
        this._labelMid = new THREE.Vector3();
        this._lineEnd = new THREE.Vector3();
        this._guideTarget = new THREE.Vector3();
    }

    /**
     * Add the selection guide to the sensors scene.
     */
    build( root ) {
        root.add( this.buildSelectionGuide() );
    }

    /**
     * Selection range stem: planar run, elevation stem, and (when elevated)
     * a direct diagonal with distance labels on each segment.
     */
    buildSelectionGuide() {
        this.selectionGuide = new THREE.Group();
        this.selectionGuide.visible = false;

        const lineMaterial = new THREE.LineBasicMaterial( {
            color: COLOUR_SELECTED,
            transparent: true,
            opacity: 0.9,
        } );

        this.selectionGroundGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.selectionGroundLine = new THREE.Line( this.selectionGroundGeom, lineMaterial );
        this.selectionGuide.add( this.selectionGroundLine );

        this.selectionVerticalGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.selectionVerticalLine = new THREE.Line(
            this.selectionVerticalGeom,
            lineMaterial.clone()
        );
        this.selectionGuide.add( this.selectionVerticalLine );

        this.selectionDiagonalGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.selectionDiagonalLine = new THREE.Line(
            this.selectionDiagonalGeom,
            lineMaterial.clone()
        );
        this.selectionDiagonalLine.material.opacity = 0.7;
        this.selectionGuide.add( this.selectionDiagonalLine );

        // Fixed-size DOM text; projected each frame like contact markers.
        this.selectionPlanarLabel = this.createDistanceLabel( 'planar' );
        this.selectionVerticalLabel = this.createDistanceLabel( 'vertical' );
        this.selectionDirectLabel = this.createDistanceLabel( 'direct' );

        this.selectionNubs = new THREE.Group();
        this.selectionGuide.add( this.selectionNubs );
        this._nubPool = [];

        return this.selectionGuide;
    }

    /**
     * Short cross-tick reused along distance guides every 10 km of true range.
     */
    createDistanceNub() {
        const half = 0.55;
        const geometry = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( -half, 0, 0 ),
            new THREE.Vector3( half, 0, 0 ),
            new THREE.Vector3( 0, 0, -half ),
            new THREE.Vector3( 0, 0, half ),
        ] );
        const material = new THREE.LineBasicMaterial( {
            color: COLOUR_SELECTED,
            transparent: true,
            opacity: 0.85,
        } );
        const nub = new THREE.LineSegments( geometry, material );
        nub.visible = false;
        return nub;
    }


    clearDistanceNubs() {
        if ( ! this.selectionNubs ) {
            return;
        }
        for ( let i = 0; i < this._nubPool.length; i++ ) {
            this._nubPool[ i ].visible = false;
        }
    }

    /**
     * Place nubs along a sensors-space segment for every 10 km of world range.
     */
    placeDistanceNubs( from, to, worldLength, startPoolIndex ) {
        if ( ! this.selectionNubs || worldLength < DISTANCE_NUB_METRES ) {
            return startPoolIndex;
        }

        const visualLength = from.distanceTo( to );
        if ( visualLength < 0.05 ) {
            return startPoolIndex;
        }

        const nubCount = Math.floor( worldLength / DISTANCE_NUB_METRES );
        let poolIndex = startPoolIndex;

        for ( let i = 1; i <= nubCount; i++ ) {
            const worldAlong = i * DISTANCE_NUB_METRES;
            if ( worldAlong >= worldLength ) {
                break;
            }
            const t = worldAlong / worldLength;
            if ( ! this._nubPool[ poolIndex ] ) {
                const nub = this.createDistanceNub();
                this._nubPool[ poolIndex ] = nub;
                this.selectionNubs.add( nub );
            }
            const nub = this._nubPool[ poolIndex ];
            nub.position.lerpVectors( from, to, t );
            nub.visible = true;
            poolIndex += 1;
        }

        return poolIndex;
    }

    /**
     * Crisp screen-space distance badge tracked to a chart-space point.
     */
    createDistanceLabel( kind ) {
        const element = document.createElement( 'span' );
        element.className = 'sensors_distance_label';
        element.dataset.sensorsDistanceLabel = kind;
        element.setAttribute( 'aria-hidden', 'true' );
        element.hidden = true;
        if ( this.sensors.domMarkers.markerRoot ) {
            this.sensors.domMarkers.markerRoot.appendChild( element );
        }
        return {
            element,
            chartPosition: new THREE.Vector3(),
            text: '',
            active: false,
        };
    }


    setDistanceLabelText( label, text ) {
        if ( ! label ) {
            return;
        }

        label.active = true;
        if ( label.text === text ) {
            return;
        }
        label.text = text;
        label.element.textContent = text;
    }


    hideDistanceLabel( label ) {
        if ( ! label ) {
            return;
        }
        label.active = false;
        label.element.hidden = true;
    }


    hideDistanceLabels() {
        this.hideDistanceLabel( this.selectionPlanarLabel );
        this.hideDistanceLabel( this.selectionVerticalLabel );
        this.hideDistanceLabel( this.selectionDirectLabel );
    }


    setLineEndpoints( geometry, a, b ) {
        const positions = geometry.attributes.position;
        positions.setXYZ( 0, a.x, a.y, a.z );
        positions.setXYZ( 1, b.x, b.y, b.z );
        positions.needsUpdate = true;
        geometry.computeBoundingSphere();
    }

    /**
     * World-space planar / vertical / direct ranges for the selected contact.
     */
    getSelectionWorldRanges() {
        const playerMesh = getPlayerMesh();
        const mesh = this.sensors.selection.selectedMesh;
        if ( ! playerMesh || ! mesh ) {
            return { planar: 0, vertical: 0, direct: 0 };
        }

        mesh.getWorldPosition( this.sensors._worldPos );
        playerMesh.getWorldPosition( this.sensors._playerWorld );
        const displayY = this.sensors.contactBlips.isWellMesh( mesh )
            ? getWaterSurfaceY()
            : this.sensors._worldPos.y;
        const dx = this.sensors._worldPos.x - this.sensors._playerWorld.x;
        const dy = displayY - this.sensors._playerWorld.y;
        const dz = this.sensors._worldPos.z - this.sensors._playerWorld.z;

        return {
            planar: Math.sqrt( dx * dx + dz * dz ),
            vertical: Math.abs( dy ),
            direct: Math.sqrt( dx * dx + dy * dy + dz * dz ),
        };
    }


    hideSelectionGuide() {
        if ( this.selectionGuide ) {
            this.selectionGuide.visible = false;
        }
        this.clearDistanceNubs();
        this.hideDistanceLabels();
    }


    syncSelectionGuide( blip ) {
        if ( ! this.selectionGuide || ! blip ) {
            this.hideSelectionGuide();
            return;
        }

        // Wells guide to the water-mouth mark; other contacts use the blip origin.
        const targetPos = blip.userData.guidePosition
            ? this._guideTarget.copy( blip.userData.guidePosition )
            : blip.position;
        const ranges = this.getSelectionWorldRanges();
        const playerBlip = this.sensors.chart.playerBlip;
        const playerY = playerBlip ? playerBlip.position.y : 0;
        // Foot of the altitude stem on the player's own altitude plane (not sea level).
        this._groundPoint.set( targetPos.x, playerY, targetPos.z );
        this.clearDistanceNubs();
        let nubIndex = 0;

        // 1. Planar run on the player's plane: centre → under the contact.
        this.sensors._lineStart.set( 0, playerY, 0 );
        this._lineEnd.copy( this._groundPoint );
        this.setLineEndpoints( this.selectionGroundGeom, this.sensors._lineStart, this._lineEnd );
        nubIndex = this.placeDistanceNubs(
            this.sensors._lineStart,
            this._lineEnd,
            ranges.planar,
            nubIndex
        );

        this._labelMid.set(
            targetPos.x * 0.5,
            playerY + 0.8,
            targetPos.z * 0.5
        );
        this.selectionPlanarLabel.chartPosition.copy( this._labelMid );
        this.setDistanceLabelText(
            this.selectionPlanarLabel,
            formatCombatDistance( ranges.planar )
        );

        // 2. Vertical stem + 3. direct diagonal when the contact is off that plane.
        const elevationDelta = Math.abs( targetPos.y - playerY );
        if ( elevationDelta > 0.15 ) {
            this.selectionVerticalLine.visible = true;
            this.setLineEndpoints(
                this.selectionVerticalGeom,
                this._groundPoint,
                targetPos
            );
            nubIndex = this.placeDistanceNubs(
                this._groundPoint,
                targetPos,
                ranges.vertical,
                nubIndex
            );
            this._labelMid.set(
                targetPos.x,
                ( playerY + targetPos.y ) * 0.5,
                targetPos.z
            );
            this.selectionVerticalLabel.chartPosition.copy( this._labelMid );
            this.setDistanceLabelText(
                this.selectionVerticalLabel,
                formatCombatDistance( ranges.vertical )
            );

            this.sensors._lineStart.set( 0, playerY, 0 );
            this.setLineEndpoints(
                this.selectionDiagonalGeom,
                this.sensors._lineStart,
                targetPos
            );
            this.placeDistanceNubs(
                this.sensors._lineStart,
                targetPos,
                ranges.direct,
                nubIndex
            );
            this.selectionDiagonalLine.visible = true;
            this._labelMid.set(
                targetPos.x * 0.5,
                ( playerY + targetPos.y ) * 0.5,
                targetPos.z * 0.5
            );
            // Nudge the direct label off the diagonal slightly so it stays readable.
            this._labelMid.y += 1.2;
            this.selectionDirectLabel.chartPosition.copy( this._labelMid );
            this.setDistanceLabelText(
                this.selectionDirectLabel,
                formatCombatDistance( ranges.direct )
            );
        }
        else {
            this.selectionVerticalLine.visible = false;
            this.selectionDiagonalLine.visible = false;
            this.hideDistanceLabel( this.selectionVerticalLabel );
            this.hideDistanceLabel( this.selectionDirectLabel );
        }

        this.selectionGuide.visible = true;
    }

    /**
     * Keep active distance badges glued to their guide midpoints.
     */
    syncDistanceLabels() {
        const labels = [
            this.selectionPlanarLabel,
            this.selectionVerticalLabel,
            this.selectionDirectLabel,
        ];
        for ( let i = 0; i < labels.length; i++ ) {
            const label = labels[ i ];
            if ( ! label || ! label.active ) {
                if ( label ) {
                    label.element.hidden = true;
                }
                continue;
            }
            this.sensors.domMarkers.projectToMarkerLayer( label.chartPosition, label.element );
        }
    }


    dispose() {
        if ( this.selectionGroundGeom ) {
            this.selectionGroundGeom.dispose();
        }
        if ( this.selectionVerticalGeom ) {
            this.selectionVerticalGeom.dispose();
        }
        if ( this.selectionDiagonalGeom ) {
            this.selectionDiagonalGeom.dispose();
        }
        if ( this.selectionGroundLine && this.selectionGroundLine.material ) {
            this.selectionGroundLine.material.dispose();
        }
        if ( this.selectionVerticalLine && this.selectionVerticalLine.material ) {
            this.selectionVerticalLine.material.dispose();
        }
        if ( this.selectionDiagonalLine && this.selectionDiagonalLine.material ) {
            this.selectionDiagonalLine.material.dispose();
        }

        const labels = [
            this.selectionPlanarLabel,
            this.selectionVerticalLabel,
            this.selectionDirectLabel,
        ];
        for ( let i = 0; i < labels.length; i++ ) {
            const label = labels[ i ];
            if ( ! label || ! label.element ) {
                continue;
            }
            if ( label.element.parentNode ) {
                label.element.parentNode.removeChild( label.element );
            }
        }
        this.selectionPlanarLabel = null;
        this.selectionVerticalLabel = null;
        this.selectionDirectLabel = null;
    }

}
