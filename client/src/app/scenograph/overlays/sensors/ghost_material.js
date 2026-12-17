/***
 * @name            sensors/ghost_material
 * @description     Noise material for sensors structure ghosts, lit by the scanner pulse
 * @namespace       l.scenograph.overlays.sensors
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import * as THREE from 'three';

/**
 * The scanner sees structures through electromagnetic interference, so a ghost
 * is a solid whose surface crawls with noise: patchy bands that drift upward
 * over a fine, flickering grain, never quite steady.
 *
 * The scanner pulse (see SensorsScannerPulse) expands from the player's ship.
 * Each fragment works out how long ago the pulse last crossed it. That drives
 * two things:
 *
 * - Energy: as the front crosses, the surface flashes and glows, fading over
 *   a moment. While energised the noise is agitated: faster, and lit nearly solid.
 * - Presence: the structure is at its most solid as the pulse crosses it, then
 *   fades toward see-through until the next pulse comes round.
 *
 * Only the area the pulse sweeps has been scanned: ghosts fade out entirely
 * beyond its reach.
 *
 * Pulses overlap in time: a fragment the current front has not reached yet
 * remembers the previous pulse that did, so nothing pops when a new pulse
 * leaves the ship.
 *
 * The noise is sampled in the ghost's own proportions (world position relative
 * to its origin, divided by its extent) because ghosts are miniatures of very
 * different sizes and should all show a similar grain.
 */
const ghostVertexShader = /* glsl */ `
    varying vec3 vWorld;
    varying vec3 vViewNormal;
    varying vec3 vViewPosition;

    void main() {
        vec4 world = modelMatrix * vec4( position, 1.0 );
        vec4 viewPosition = viewMatrix * world;

        vec3 viewNormal = normalMatrix * normal;
        vViewNormal = length( viewNormal ) > 0.0 ? normalize( viewNormal ) : vec3( 0.0, 0.0, 1.0 );
        vViewPosition = -viewPosition.xyz;
        vWorld = world.xyz;

        gl_Position = projectionMatrix * viewPosition;
    }
`;

const ghostFragmentShader = /* glsl */ `
    uniform float time;
    uniform float seed;
    uniform vec3 colour;
    uniform float opacity;
    uniform float extent;
    uniform vec3 origin;
    uniform vec3 pulseOrigin;
    uniform float pulseRadius;
    uniform float pulseSpeed;
    uniform float pulsePeriod;
    uniform float pulseReach;
    uniform float pulseFarStrength;
    uniform float pulsesBefore;

    varying vec3 vWorld;
    varying vec3 vViewNormal;
    varying vec3 vViewPosition;

    const vec3 ELECTRIC = vec3( 0.55, 0.78, 1.0 );
    const vec3 ENERGISED = vec3( 0.9, 0.97, 1.0 );
    // Seconds for an energised surface to settle back to its resting noise.
    const float AFTERGLOW = 0.8;
    // Time constant of the fade from solid to see-through after a pulse. It is
    // rescaled (see fadeSincePass) to land on see-through as the next pulse is due.
    const float FADE_SECONDS = 1.2;
    // How visible a structure is when no pulse has lit it for a while.
    const float SEE_THROUGH = 0.05;
    // Chart units either side of the front that flash as it crosses.
    const float FRONT_WIDTH = 0.25;
    // Chart units over which a ghost dissolves at the edge of the scanned area.
    const float EDGE_FADE = 2.0;

    float hash31( vec3 p ) {
        p = fract( p * 0.1031 );
        p += dot( p, p.zyx + 31.32 );
        return fract( ( p.x + p.y ) * p.z );
    }

    float valueNoise( vec3 x ) {
        vec3 cell = floor( x );
        vec3 f = fract( x );
        f = f * f * ( 3.0 - 2.0 * f );

        float x00 = mix( hash31( cell ), hash31( cell + vec3( 1.0, 0.0, 0.0 ) ), f.x );
        float x10 = mix( hash31( cell + vec3( 0.0, 1.0, 0.0 ) ), hash31( cell + vec3( 1.0, 1.0, 0.0 ) ), f.x );
        float x01 = mix( hash31( cell + vec3( 0.0, 0.0, 1.0 ) ), hash31( cell + vec3( 1.0, 0.0, 1.0 ) ), f.x );
        float x11 = mix( hash31( cell + vec3( 0.0, 1.0, 1.0 ) ), hash31( cell + vec3( 1.0, 1.0, 1.0 ) ), f.x );
        return mix( mix( x00, x10, f.y ), mix( x01, x11, f.y ), f.z );
    }

    // Seconds since a pulse last crossed this fragment, or -1.0 if none has.
    //
    // Pulses leave the ship every pulsePeriod and keep expanding past the
    // current one, so if the current front has not reached this fragment, an
    // earlier pulse crossed it a whole number of periods before. Only pulses
    // sent since the chart opened count (pulsesBefore), or ghosts would
    // light up for pulses that never happened.
    float secondsSincePass( float gap ) {
        float seconds = gap / pulseSpeed;
        if ( seconds >= 0.0 ) {
            return seconds;
        }

        float pulsesSkipped = ceil( -seconds / pulsePeriod );
        if ( pulsesSkipped > pulsesBefore ) {
            return -1.0;
        }
        return seconds + pulsesSkipped * pulsePeriod;
    }

    // 1.0 as a pulse crosses, easing down to exactly 0.0 when the next pulse is
    // due, so a structure settles back to its see-through level before it is
    // lit again. A plain exponential would still be partway up when cut off.
    float fadeSincePass( float seconds ) {
        float floorAtNextPulse = exp( -pulsePeriod / FADE_SECONDS );
        float fade = ( exp( -seconds / FADE_SECONDS ) - floorAtNextPulse ) / ( 1.0 - floorAtNextPulse );
        return max( fade, 0.0 );
    }

    void main() {
        float distanceFromShip = distance( vWorld, pulseOrigin );
        float gap = pulseRadius - distanceFromShip;
        float seconds = secondsSincePass( gap );
        float passed = step( 0.0, seconds );

        // The pulse weakens with range.
        float strength = mix( 1.0, pulseFarStrength, clamp( distanceFromShip / pulseReach, 0.0, 1.0 ) );

        float afterglow = passed * exp( -max( seconds, 0.0 ) / AFTERGLOW );
        float front = exp( -abs( gap ) / FRONT_WIDTH );
        float energy = clamp( afterglow * 0.8 + front, 0.0, 1.0 ) * strength;
        float presence = passed * fadeSincePass( max( seconds, 0.0 ) ) * strength;
        float visibility = mix( SEE_THROUGH, 1.0, presence );

        vec3 local = ( vWorld - origin ) / max( extent, 0.0001 ) + seed;
        // Broad bands creeping up the structure, and a fine grain over the top
        // that churns faster the more energised the structure is.
        float bands = valueNoise( local * 4.0 + vec3( 0.0, -time * 0.5, 0.0 ) );
        float grain = valueNoise( local * 11.0 + vec3( 0.0, 0.0, time * ( 1.5 + energy * 6.0 ) ) );
        float noise = mix( bands, grain, 0.5 );

        // Resting: patchy. Energised: nearly solid and agitated.
        float resting = 0.2 + 0.8 * smoothstep( 0.3, 0.75, noise );
        float agitated = 0.75 + 0.25 * grain;
        float body = mix( resting, agitated, energy );

        // Edges glow where the surface turns away, so a see-through structure
        // still reads as a shape.
        // Clamped: rounding can push the dot product just past 1, and pow()
        // of a negative base is undefined.
        float facing = clamp( abs( dot( normalize( vViewNormal ), normalize( vViewPosition ) ) ), 0.0, 1.0 );
        float rim = pow( 1.0 - facing, 2.0 );

        vec3 base = mix( colour, ELECTRIC, 0.5 );
        vec3 rgb = mix( base, ENERGISED, energy ) + ELECTRIC * rim * 0.4;

        // Nothing past the pulse's reach has been scanned. Fade rather than cut,
        // so a structure straddling the edge dissolves instead of being sliced.
        float scanned = 1.0 - smoothstep( pulseReach - EDGE_FADE, pulseReach, distanceFromShip );

        float alpha = visibility * scanned * ( opacity * ( 0.3 + 0.7 * body ) + rim * 0.35 );
        gl_FragColor = vec4( rgb, clamp( alpha, 0.0, 1.0 ) );
    }
`;

/**
 * Create the noise material for one structure ghost.
 *
 * Each ghost gets its own material (and seed) so neighbours don't crawl in
 * step. `field` holds the uniform objects shared by every ghost (clock and
 * scanner pulse), owned by SensorsScannerPulse. `extent` and `origin`
 * describe the ghost in chart space and are kept current by
 * SensorsContactBlips as the ghost is laid out.
 *
 * @param {number} colour Base colour.
 * @param {number} opacity Overall opacity.
 * @param {Object} field Shared pulse and clock uniforms.
 * @returns {THREE.ShaderMaterial}
 */
export function createGhostMaterial( colour, opacity, field ) {
    return new THREE.ShaderMaterial( {
        uniforms: {
            ...field,
            seed: { value: Math.random() * 100 },
            // Raw values: the shader writes display colour directly, with no
            // output colour space conversion.
            colour: { value: new THREE.Color().setHex( colour, THREE.LinearSRGBColorSpace ) },
            opacity: { value: opacity },
            extent: { value: 1 },
            origin: { value: new THREE.Vector3() },
        },
        vertexShader: ghostVertexShader,
        fragmentShader: ghostFragmentShader,
        transparent: true,
        depthWrite: false,
    } );
}
