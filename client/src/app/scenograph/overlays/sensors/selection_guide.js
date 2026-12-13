/***
 * @name            SensorsSelectionGuide
 * @description     Selection range stems, distance nubs, and labels
 * @namespace       l.scenograph.overlays.sensors.selectionGuide
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import {
    DISTANCE_NUB_METRES,
    COLOUR_SELECTED,
} from '@/scenograph/overlays/sensors/constants.js';
import * as THREE from 'three';

export default class SensorsSelectionGuide {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
    }

    /**
     * Selection range stem: planar run, elevation stem, and (when elevated)
     * a direct diagonal with distance labels on each segment.
     */
    buildSelectionGuide() {
        this.sensors.selectionGuide = new THREE.Group();
        this.sensors.selectionGuide.visible = false;

        const lineMaterial = new THREE.LineBasicMaterial( {
            color: COLOUR_SELECTED,
            transparent: true,
            opacity: 0.9,
        } );

        this.sensors.selectionGroundGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.sensors.selectionGroundLine = new THREE.Line( this.sensors.selectionGroundGeom, lineMaterial );
        this.sensors.selectionGuide.add( this.sensors.selectionGroundLine );

        this.sensors.selectionVerticalGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.sensors.selectionVerticalLine = new THREE.Line(
            this.sensors.selectionVerticalGeom,
            lineMaterial.clone()
        );
        this.sensors.selectionGuide.add( this.sensors.selectionVerticalLine );

        this.sensors.selectionDiagonalGeom = new THREE.BufferGeometry().setFromPoints( [
            new THREE.Vector3( 0, 0, 0 ),
            new THREE.Vector3( 0, 0, 0 ),
        ] );
        this.sensors.selectionDiagonalLine = new THREE.Line(
            this.sensors.selectionDiagonalGeom,
            lineMaterial.clone()
        );
        this.sensors.selectionDiagonalLine.material.opacity = 0.7;
        this.sensors.selectionGuide.add( this.sensors.selectionDiagonalLine );

        // Fixed-size DOM text; projected each frame like contact markers.
        this.sensors.selectionPlanarLabel = this.createDistanceLabel( 'planar' );
        this.sensors.selectionVerticalLabel = this.createDistanceLabel( 'vertical' );
        this.sensors.selectionDirectLabel = this.createDistanceLabel( 'direct' );

        this.sensors.selectionNubs = new THREE.Group();
        this.sensors.selectionGuide.add( this.sensors.selectionNubs );
        this.sensors._nubPool = [];

        return this.sensors.selectionGuide;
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
        if ( ! this.sensors.selectionNubs ) {
            return;
        }
        for ( let i = 0; i < this.sensors._nubPool.length; i++ ) {
            this.sensors._nubPool[ i ].visible = false;
        }
    }

    /**
     * Place nubs along a sensors-space segment for every 10 km of world range.
     */
    placeDistanceNubs( from, to, worldLength, startPoolIndex ) {
        if ( ! this.sensors.selectionNubs || worldLength < DISTANCE_NUB_METRES ) {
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
            if ( ! this.sensors._nubPool[ poolIndex ] ) {
                const nub = this.createDistanceNub();
                this.sensors._nubPool[ poolIndex ] = nub;
                this.sensors.selectionNubs.add( nub );
            }
            const nub = this.sensors._nubPool[ poolIndex ];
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
        if ( this.sensors.markerRoot ) {
            this.sensors.markerRoot.appendChild( element );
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
        this.hideDistanceLabel( this.sensors.selectionPlanarLabel );
        this.hideDistanceLabel( this.sensors.selectionVerticalLabel );
        this.hideDistanceLabel( this.sensors.selectionDirectLabel );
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
        const playerMesh = this.sensors.format.getPlayerMesh();
        const mesh = this.sensors.selectedMesh;
        if ( ! playerMesh || ! mesh ) {
            return { planar: 0, vertical: 0, direct: 0 };
        }

        mesh.getWorldPosition( this.sensors._worldPos );
        playerMesh.getWorldPosition( this.sensors._playerWorld );
        const displayY = this.sensors.contactBlips.isWellMesh( mesh )
            ? this.sensors.format.getWaterSurfaceY()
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


    syncSelectionGuide( blip ) {
        if ( ! this.sensors.selectionGuide || ! blip ) {
            if ( this.sensors.selectionGuide ) {
                this.sensors.selectionGuide.visible = false;
            }
            this.clearDistanceNubs();
            this.hideDistanceLabels();
            return;
        }

        // Wells guide to the water-mouth mark; other contacts use the blip origin.
        const targetPos = blip.userData.guidePosition
            ? this.sensors._guideTarget.copy( blip.userData.guidePosition )
            : blip.position;
        const ranges = this.getSelectionWorldRanges();
        const playerY = this.sensors.playerBlip ? this.sensors.playerBlip.position.y : 0;
        // Foot of the altitude stem on the player's own altitude plane (not sea level).
        this.sensors._groundPoint.set( targetPos.x, playerY, targetPos.z );
        this.clearDistanceNubs();
        let nubIndex = 0;

        // 1. Planar run on the player's plane: centre → under the contact.
        this.sensors._lineStart.set( 0, playerY, 0 );
        this.sensors._lineEnd.copy( this.sensors._groundPoint );
        this.setLineEndpoints( this.sensors.selectionGroundGeom, this.sensors._lineStart, this.sensors._lineEnd );
        nubIndex = this.placeDistanceNubs(
            this.sensors._lineStart,
            this.sensors._lineEnd,
            ranges.planar,
            nubIndex
        );

        this.sensors._labelMid.set(
            targetPos.x * 0.5,
            playerY + 0.8,
            targetPos.z * 0.5
        );
        this.sensors.selectionPlanarLabel.chartPosition.copy( this.sensors._labelMid );
        this.setDistanceLabelText(
            this.sensors.selectionPlanarLabel,
            this.sensors.format.formatDistance( ranges.planar )
        );

        // 2. Vertical stem + 3. direct diagonal when the contact is off that plane.
        const elevationDelta = Math.abs( targetPos.y - playerY );
        if ( elevationDelta > 0.15 ) {
            this.sensors.selectionVerticalLine.visible = true;
            this.setLineEndpoints(
                this.sensors.selectionVerticalGeom,
                this.sensors._groundPoint,
                targetPos
            );
            nubIndex = this.placeDistanceNubs(
                this.sensors._groundPoint,
                targetPos,
                ranges.vertical,
                nubIndex
            );
            this.sensors._labelMid.set(
                targetPos.x,
                ( playerY + targetPos.y ) * 0.5,
                targetPos.z
            );
            this.sensors.selectionVerticalLabel.chartPosition.copy( this.sensors._labelMid );
            this.setDistanceLabelText(
                this.sensors.selectionVerticalLabel,
                this.sensors.format.formatDistance( ranges.vertical )
            );

            this.sensors._lineStart.set( 0, playerY, 0 );
            this.setLineEndpoints(
                this.sensors.selectionDiagonalGeom,
                this.sensors._lineStart,
                targetPos
            );
            this.placeDistanceNubs(
                this.sensors._lineStart,
                targetPos,
                ranges.direct,
                nubIndex
            );
            this.sensors.selectionDiagonalLine.visible = true;
            this.sensors._labelMid.set(
                targetPos.x * 0.5,
                ( playerY + targetPos.y ) * 0.5,
                targetPos.z * 0.5
            );
            // Nudge the direct label off the diagonal slightly so it stays readable.
            this.sensors._labelMid.y += 1.2;
            this.sensors.selectionDirectLabel.chartPosition.copy( this.sensors._labelMid );
            this.setDistanceLabelText(
                this.sensors.selectionDirectLabel,
                this.sensors.format.formatDistance( ranges.direct )
            );
        }
        else {
            this.sensors.selectionVerticalLine.visible = false;
            this.sensors.selectionDiagonalLine.visible = false;
            this.hideDistanceLabel( this.sensors.selectionVerticalLabel );
            this.hideDistanceLabel( this.sensors.selectionDirectLabel );
        }

        this.sensors.selectionGuide.visible = true;
    }

    /**
     * Keep active distance badges glued to their guide midpoints.
     */
    syncDistanceLabels() {
        const labels = [
            this.sensors.selectionPlanarLabel,
            this.sensors.selectionVerticalLabel,
            this.sensors.selectionDirectLabel,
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

}
