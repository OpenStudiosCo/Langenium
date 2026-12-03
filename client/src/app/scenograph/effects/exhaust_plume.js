/**
 * Exhaust plume presentation shared by aircraft.
 *
 * Owns cruise trail, afterburner wake, optional shock-diamond Afterburner,
 * and the colour / blend update driven by a speed + thrusting signal.
 */

import * as THREE from 'three';

import l from '@/helpers/l.js';
import Afterburner from '@/scenograph/effects/afterburner.js';

export default class ExhaustPlume {

    /**
     * @param {THREE.Object3D} mesh Aircraft root mesh.
     * @param {object} options
     * @param {number} [options.offsetY=1.2]
     * @param {number} [options.offsetZ=1.5]
     * @param {THREE.Object3D} [options.thrusterContainer] Existing exhaust container (local Y aft).
     * @param {boolean} [options.createThrusterContainer=false] Build a bare container when none given.
     */
    constructor( mesh, options = {} ) {
        this.mesh = mesh;
        this.offsetY = options.offsetY !== undefined ? options.offsetY : 1.2;
        this.offsetZ = options.offsetZ !== undefined ? options.offsetZ : 1.5;
        this.afterburnerBlend = 0;
        this.trailAnchor = new THREE.Vector3();
        this.ownsThrusterContainer = false;

        this.thrusterContainer = options.thrusterContainer || null;
        if ( ! this.thrusterContainer && options.createThrusterContainer ) {
            this.thrusterContainer = new THREE.Object3D();
            this.thrusterContainer.name = 'ExhaustThruster';
            this.thrusterContainer.rotation.x = Math.PI / 2;
            this.thrusterContainer.position.set( 0, this.offsetY, this.offsetZ );
            mesh.add( this.thrusterContainer );
            this.ownsThrusterContainer = true;
        }

        this.afterburner = this.thrusterContainer
            ? new Afterburner( this.thrusterContainer )
            : null;

        const trailFx = l.current_scene.effects.trail;

        this.cruiseTrail = trailFx.createTrail(
            mesh, 0, this.offsetY, this.offsetZ,
            { trailLength: 4, advanceFrequency: 69, headScale: 0.25, nameSuffix: ' Cruise Trail' }
        );
        this.cruiseTrail.mesh.visible = false;
        this.cruiseTrail.mesh.material.uniforms.headColor.value.w = 0;
        this.cruiseTrail.mesh.material.uniforms.tailColor.value.w = 0;

        this.trail = trailFx.createTrail(
            mesh, 0, this.offsetY, this.offsetZ,
            { trailLength: 8, advanceFrequency: 48, headScale: 0.28, nameSuffix: ' Afterburner Trail' }
        );
        this.trail.mesh.visible = false;
        this.trail.mesh.material.uniforms.headColor.value.w = 0;
        this.trail.mesh.material.uniforms.tailColor.value.w = 0;
    }

    /**
     * Drive trails and shock diamonds from a normalised flight signal.
     *
     * @param {object} signal
     * @param {number} signal.speed Absolute speed in the same units as airSpeed / cruiseForward.
     * @param {boolean} signal.thrusting Whether exhaust should be visible.
     * @param {number} signal.cruiseForward Cruise cap before afterburner.
     * @param {number} signal.maxForward Top speed for turbulence ramp.
     */
    update( signal ) {
        if ( ! this.trail || ! this.cruiseTrail ) {
            return;
        }

        const speed = Math.max( 0, signal.speed || 0 );
        const thrusting = !! signal.thrusting;
        const cruiseCap = signal.cruiseForward || ( 400 / 60 );
        const maxForward = signal.maxForward || cruiseCap;
        const fadeIn = 380 / 60;
        const fadeOut = 420 / 60;
        const nodeSpacing = ( 35 / 60 ) * ( 60 / 48 );
        const cruiseJitter = 0.012;

        const warmHeadR = 1.0;
        const warmHeadG = 0.83;
        const warmHeadB = 0.58;
        const warmTailR = 0.52;
        const warmTailG = 0.16;
        const warmTailB = 0.14;
        const blueHeadR = 0.45;
        const blueHeadG = 0.75;
        const blueHeadB = 1.0;
        const blueTailR = 0.25;
        const blueTailG = 0.45;
        const blueTailB = 0.95;

        let blendTarget = 0;
        if ( speed >= fadeOut ) {
            blendTarget = 1;
        }
        else if ( speed > fadeIn ) {
            blendTarget = ( speed - fadeIn ) / ( fadeOut - fadeIn );
        }

        this.afterburnerBlend += ( blendTarget - this.afterburnerBlend ) * 0.15;
        if ( Math.abs( this.afterburnerBlend - blendTarget ) < 0.002 ) {
            this.afterburnerBlend = blendTarget;
        }

        const cruiseWeight = 1 - this.afterburnerBlend;
        const afterburnerWeight = this.afterburnerBlend;
        const cruiseAlpha = 0.8 * cruiseWeight + 0.25 * afterburnerWeight;

        let turbulence = 0;
        if ( speed > cruiseCap ) {
            turbulence = Math.min( 1, ( speed - cruiseCap ) / Math.max( 0.001, maxForward - cruiseCap ) );
        }
        const jitter = turbulence * turbulence * 0.045;

        if ( ! thrusting ) {
            this.hide();
            return;
        }

        this.mesh.updateMatrixWorld( true );

        const sheathBlend = afterburnerWeight;
        const headR = warmHeadR + ( blueHeadR - warmHeadR ) * sheathBlend;
        const headG = warmHeadG + ( blueHeadG - warmHeadG ) * sheathBlend;
        const headB = warmHeadB + ( blueHeadB - warmHeadB ) * sheathBlend;
        const tailR = warmTailR + ( blueTailR - warmTailR ) * sheathBlend;
        const tailG = warmTailG + ( blueTailG - warmTailG ) * sheathBlend;
        const tailB = warmTailB + ( blueTailB - warmTailB ) * sheathBlend;

        if ( cruiseAlpha > 0.01 ) {
            if ( ! this.cruiseTrail.mesh.visible ) {
                this.cruiseTrail.reset();
                this.cruiseTrail.lastAdvanceTime = 0;
                this.cruiseTrail.mesh.visible = true;
            }
            this.cruiseTrail.targetObject.position.set(
                ( Math.random() * 2 - 1 ) * cruiseJitter,
                this.offsetY + ( Math.random() * 2 - 1 ) * cruiseJitter * 0.5,
                this.offsetZ
            );
            this.cruiseTrail.mesh.material.uniforms.headColor.value.set( headR, headG, headB, cruiseAlpha );
            this.cruiseTrail.mesh.material.uniforms.tailColor.value.set( tailR, tailG, tailB, 0.3 * cruiseAlpha );
            this.cruiseTrail.update();
        }
        else {
            this.cruiseTrail.mesh.material.uniforms.headColor.value.w = 0;
            this.cruiseTrail.mesh.material.uniforms.tailColor.value.w = 0;
            this.cruiseTrail.mesh.visible = false;
        }

        if ( afterburnerWeight > 0.01 ) {
            if ( ! this.trail.mesh.visible ) {
                this.trail.reset();
                this.trail.lastAdvanceTime = 0;
                this.trail.mesh.visible = true;
                this.trailAnchor.copy( this.mesh.position );
            }

            this.trail.targetObject.position.set(
                ( Math.random() * 2 - 1 ) * jitter,
                this.offsetY + ( Math.random() * 2 - 1 ) * jitter * 0.5,
                this.offsetZ
            );

            this.trail.mesh.material.uniforms.headColor.value.set( headR, headG, headB, 0.18 * afterburnerWeight );
            this.trail.mesh.material.uniforms.tailColor.value.set( tailR, tailG, tailB, 0.06 * afterburnerWeight );

            const traveled = this.mesh.position.distanceTo( this.trailAnchor );
            const steps = Math.min( 8, Math.floor( traveled / Math.max( 0.05, nodeSpacing ) ) );
            let i = 0;
            for ( i = 0; i < steps; i++ ) {
                this.trail.advance();
            }
            if ( steps > 0 && traveled > 0 ) {
                this.trailAnchor.lerp( this.mesh.position, ( steps * nodeSpacing ) / traveled );
            }
            this.trail.updateHead();
            this.trail.geometry.computeBoundingSphere();
        }
        else {
            this.trail.mesh.material.uniforms.headColor.value.w = 0;
            this.trail.mesh.material.uniforms.tailColor.value.w = 0;
            this.trail.mesh.visible = false;
        }

        if ( this.afterburner ) {
            this.afterburner.update( speed, this.afterburnerBlend, turbulence );
        }
    }

    hide() {
        if ( this.cruiseTrail && this.cruiseTrail.mesh ) {
            this.cruiseTrail.mesh.material.uniforms.headColor.value.set( 1.0, 0.83, 0.58, 0 );
            this.cruiseTrail.mesh.material.uniforms.tailColor.value.set( 0.52, 0.16, 0.14, 0 );
            this.cruiseTrail.mesh.visible = false;
        }
        if ( this.trail && this.trail.mesh ) {
            this.trail.mesh.material.uniforms.headColor.value.set( 1.0, 0.83, 0.58, 0 );
            this.trail.mesh.material.uniforms.tailColor.value.set( 0.52, 0.16, 0.14, 0 );
            this.trail.mesh.visible = false;
        }
        this.afterburnerBlend = 0;
        if ( this.afterburner ) {
            this.afterburner.update( 0, 0 );
        }
    }

    dispose() {
        this.hide();
        if ( this.cruiseTrail ) {
            this.cruiseTrail.destroyMesh();
            this.cruiseTrail.deactivate();
            this.cruiseTrail = null;
        }
        if ( this.trail ) {
            this.trail.destroyMesh();
            this.trail.deactivate();
            this.trail = null;
        }
        if ( this.ownsThrusterContainer && this.thrusterContainer && this.mesh ) {
            this.mesh.remove( this.thrusterContainer );
        }
        this.afterburner = null;
        this.thrusterContainer = null;
    }

}
