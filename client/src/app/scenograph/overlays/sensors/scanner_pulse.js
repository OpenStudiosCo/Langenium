/***
 * @name            SensorsScannerPulse
 * @description     Scanner pulse expanding from the player's ship across the sensors chart
 * @namespace       l.scenograph.overlays.sensors.scannerPulse
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import * as THREE from 'three';

// Chart units per second.
const PULSE_SPEED = 14;
const PULSE_PERIOD_SECONDS = 3.5;
// The front reaches the degree ring just as the next pulse leaves the ship.
// Ghosts remember the previous pulse until it is replaced (see ghost_material.js),
// so the restart is invisible.
const PULSE_REACH = PULSE_SPEED * PULSE_PERIOD_SECONDS;
// The pulse weakens with range; this is its strength at the outer edge.
const PULSE_FAR_STRENGTH = 0.4;

const ringVertexShader = /* glsl */ `
    varying vec2 vPlane;

    void main() {
        // Disc plane coordinates, before the mesh is laid flat.
        vPlane = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }
`;

const ringFragmentShader = /* glsl */ `
    uniform float pulseRadius;
    uniform float pulseSpeed;
    uniform float pulseReach;
    uniform float pulseFarStrength;

    varying vec2 vPlane;

    const vec3 ELECTRIC = vec3( 0.55, 0.78, 1.0 );

    void main() {
        float distanceFromShip = length( vPlane );
        float gap = pulseRadius - distanceFromShip;

        // A thin front with a faint wash trailing behind it.
        float front = exp( -abs( gap ) / 0.25 );
        float wash = step( 0.0, gap ) * exp( -gap / ( pulseSpeed * 0.35 ) );
        float discEdge = 1.0 - smoothstep( pulseReach * 0.8, pulseReach, distanceFromShip );
        float strength = mix( 1.0, pulseFarStrength, clamp( distanceFromShip / pulseReach, 0.0, 1.0 ) );

        float alpha = ( front * 0.35 + wash * 0.05 ) * strength * discEdge;
        gl_FragColor = vec4( ELECTRIC, alpha );
    }
`;

export default class SensorsScannerPulse {

    sensors;
    ring;

    constructor( sensors ) {
        this.sensors = sensors;
        this.ring = null;
        this.startSeconds = 0;

        // Shared by reference with every structure ghost material and the ring,
        // so one update here drives them all.
        this.uniforms = {
            time: { value: 0 },
            pulseOrigin: { value: new THREE.Vector3() },
            pulseRadius: { value: 0 },
            pulseSpeed: { value: PULSE_SPEED },
            pulsePeriod: { value: PULSE_PERIOD_SECONDS },
            pulseReach: { value: PULSE_REACH },
            pulseFarStrength: { value: PULSE_FAR_STRENGTH },
            // Pulses sent since the chart opened, before the current one.
            // Ghosts only remember pulses that really happened.
            pulsesBefore: { value: 0 },
        };
    }

    /**
     * Add the visible pulse front to the sensors scene.
     * A flat disc on the chart plane, shaded to show only the expanding ring.
     */
    build( root ) {
        // The shader reads the disc's own x/y coordinates, so the geometry stays
        // upright and the mesh is laid flat instead.
        const geometry = new THREE.CircleGeometry( PULSE_REACH, 96 );

        const material = new THREE.ShaderMaterial( {
            uniforms: {
                pulseRadius: this.uniforms.pulseRadius,
                pulseSpeed: this.uniforms.pulseSpeed,
                pulseReach: this.uniforms.pulseReach,
                pulseFarStrength: this.uniforms.pulseFarStrength,
            },
            vertexShader: ringVertexShader,
            fragmentShader: ringFragmentShader,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
        } );

        this.ring = new THREE.Mesh( geometry, material );
        this.ring.name = 'ScannerPulseRing';
        this.ring.rotation.x = -Math.PI / 2;
        this.ring.renderOrder = 1;
        root.add( this.ring );
    }

    /**
     * Whether any part of a ghost, given its chart position and extent, lies
     * inside the area the pulse sweeps. Ghosts outside it are not scanned, so
     * they are not shown.
     */
    covers( position, extent ) {
        const playerBlip = this.sensors.chart.playerBlip;
        if ( ! playerBlip ) {
            return false;
        }

        return playerBlip.position.distanceTo( position ) - extent <= PULSE_REACH;
    }

    /**
     * Send a fresh pulse from the ship, e.g. as the chart opens.
     */
    restart() {
        this.startSeconds = performance.now() * 0.001;

        // The chart renders once on opening, before the first animate; make
        // sure that frame shows a fresh pulse and not the last session's.
        this.uniforms.pulseRadius.value = 0;
        this.uniforms.pulsesBefore.value = 0;
    }

    /**
     * Move the pulse front on and re-centre it on the player's blip.
     */
    advance() {
        const nowSeconds = performance.now() * 0.001;
        this.uniforms.time.value = nowSeconds;

        const secondsSinceRestart = nowSeconds - this.startSeconds;
        this.uniforms.pulsesBefore.value = Math.floor( secondsSinceRestart / PULSE_PERIOD_SECONDS );

        const secondsIntoPulse = secondsSinceRestart % PULSE_PERIOD_SECONDS;
        const radius = secondsIntoPulse * PULSE_SPEED;
        this.uniforms.pulseRadius.value = radius;

        const playerBlip = this.sensors.chart.playerBlip;
        if ( ! playerBlip ) {
            return;
        }
        this.uniforms.pulseOrigin.value.copy( playerBlip.position );
        this.ring.position.copy( playerBlip.position );
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * Before the blips, so ghosts are laid out against this frame's pulse.
     *
     * @method animate
     * @memberof SensorsScannerPulse
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate() {
        const sensors = l.scenograph.overlays.sensors;
        if ( ! sensors || ! sensors.open || ! sensors.scannerPulse.ring ) {
            return;
        }

        sensors.scannerPulse.advance();
    }


    dispose() {
        if ( ! this.ring ) {
            return;
        }

        this.sensors.scene.root.remove( this.ring );
        this.sensors.scene.disposeOwned( this.ring );
        this.ring = null;
    }

}
