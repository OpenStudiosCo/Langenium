/**
 * Headless checks for guidance helpers and decoy diversion rules.
 *
 * Imports only dependency-free modules so Node can load them with
 * --experimental-strip-types (extensionless TS graphs break under Node ESM).
 *
 * Run from game/: node --experimental-strip-types tests/missile_guidance.test.mjs
 */

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );

const { rotateToward, vec3, normalize, dot, distance, addScaled, sub } = await import(
    pathToFileURL( path.join( root, 'src/combat/vectors.ts' ) ).href
);
const { DEFAULT_MISSILE_CONFIG } = await import(
    pathToFileURL( path.join( root, 'src/combat/missileConfig.ts' ) ).href
);
const { clearCombatEvents, drainCombatEvents, emitCombatEvent } = await import(
    pathToFileURL( path.join( root, 'src/combat/events.ts' ) ).href
);
const { combatantDisplayName } = await import(
    pathToFileURL( path.join( root, 'src/combat/naming.ts' ) ).href
);
const clientRoot = path.resolve( root, '../client/src/app/ui' );
const { formatCombatLogLine } = await import(
    pathToFileURL( path.join( clientRoot, 'combat_log.js' ) ).href
);

// Mirrors game/src/combat/threats.ts — kept local so this file stays Node-loadable.
function missileEligibleForDivert( missilePos, decoyPos, divertRange, seekingDefender, hostile ) {
    if ( ! seekingDefender || ! hostile ) {
        return false;
    }
    return distance( missilePos, decoyPos ) <= divertRange;
}

const DIVERT_RANGE = 900;

function simulateLimitedTurn( {
    position,
    direction,
    target,
    maxTurnRate,
    speed,
    dt,
} ) {
    const desired = normalize( sub( target, position ) );
    const nextDir = rotateToward( direction, desired, maxTurnRate * dt );
    const nextPos = addScaled( vec3(), position, nextDir, speed * dt );
    return { position: nextPos, direction: nextDir };
}

clearCombatEvents();

// --- rotateToward respects max turn ---
{
    const from = vec3( 0, 0, -1 );
    const to = vec3( 0, 0, 1 );
    const stepped = rotateToward( from, to, 0.5 );
    const angle = Math.acos( Math.max( -1, Math.min( 1, dot( from, normalize( stepped ) ) ) ) );
    assert.ok( angle <= 0.5 + 1e-5, 'turn step must not exceed maxRadians' );
    assert.ok( angle > 0.45, 'turn step should consume the turn budget on a large error' );
}

// --- cannot reverse in one frame at default turn rate ---
{
    const step = simulateLimitedTurn( {
        position: vec3( 0, 0, 0 ),
        direction: vec3( 0, 0, -1 ),
        target: vec3( 0, 0, 100 ),
        maxTurnRate: DEFAULT_MISSILE_CONFIG.maxTurnRate,
        speed: DEFAULT_MISSILE_CONFIG.maxSpeed,
        dt: 1 / 60,
    } );
    const facingDot = dot( step.direction, normalize( vec3( 0, 0, 1 ) ) );
    assert.ok( facingDot < 0.5, 'missile must not fully reverse in one frame' );
}

// --- overshoot: limited turn fails a head-on intercept against a close target ---
{
    let position = vec3( 0, 0, 0 );
    let direction = vec3( 0, 0, -1 );
    const target = vec3( 0, 0, -20 );

    for ( let t = 0; t < 45; t++ ) {
        const step = simulateLimitedTurn( {
            position,
            direction,
            target,
            maxTurnRate: 0.8,
            speed: 260,
            dt: 1 / 60,
        } );
        position = step.position;
        direction = step.direction;
    }
    assert.ok( position.z < target.z, 'fast missile with low turn rate should overshoot' );
}

// --- after overshoot, heading turns back toward a new target (reacquire intent) ---
{
    let position = vec3( 0, 0, -80 );
    let direction = vec3( 0, 0, -1 );
    const target = vec3( 40, 0, -40 );

    const beforeDot = dot( direction, normalize( sub( target, position ) ) );
    for ( let t = 0; t < 90; t++ ) {
        const step = simulateLimitedTurn( {
            position,
            direction,
            target,
            maxTurnRate: 1.4,
            speed: 120,
            dt: 1 / 60,
        } );
        position = step.position;
        direction = step.direction;
    }
    const afterDot = dot( direction, normalize( sub( target, position ) ) );
    assert.ok( afterDot > beforeDot + 0.15, 'seeker should yaw toward the new target after overshoot' );
}

// --- divert eligibility ---
{
    const decoyPos = vec3( 0, 0, 0 );
    const near = vec3( 0, 0, 200 );
    const far = vec3( 0, 0, 2000 );
    assert.equal( missileEligibleForDivert( near, decoyPos, DIVERT_RANGE, true, true ), true );
    assert.equal( missileEligibleForDivert( far, decoyPos, DIVERT_RANGE, true, true ), false );
    assert.equal( missileEligibleForDivert( near, decoyPos, DIVERT_RANGE, true, false ), false );
    assert.equal( missileEligibleForDivert( near, decoyPos, DIVERT_RANGE, false, true ), false );
}

// --- decoy drift + lifetime (mirrors DecoyBeacon.simulate / isAlive) ---
{
    const position = vec3( 0, 0, 0 );
    const velocity = vec3( 40, 0, 0 );
    const createdAt = 1000;
    const lifetimeMs = 500;
    addScaled( position, position, velocity, 0.2 );
    assert.ok( position.x > 0, 'decoy should drift' );
    assert.equal( ( 1200 - createdAt ) < lifetimeMs, true );
    assert.equal( ( 1600 - createdAt ) < lifetimeMs, false );
}

// --- combat events distinguish deploy vs divert ---
{
    clearCombatEvents();
    emitCombatEvent( 'countermeasure_deployed', { diverted: 0 }, 1 );
    emitCombatEvent( 'missile_diverted', { decoyId: 'x' }, 2 );
    emitCombatEvent( 'missile_hit', { attackerName: 'Player', defenderName: 'Pirate One', damage: 20 }, 3 );
    emitCombatEvent( 'aircraft_destroyed', { name: 'Pirate One', killerName: 'Player' }, 4 );
    emitCombatEvent( 'aircraft_respawned', { name: 'Pirate One', location: 'start' }, 5 );
    const events = drainCombatEvents();
    assert.equal( events.length, 5 );
    assert.equal( events[ 0 ].type, 'countermeasure_deployed' );
    assert.equal( events[ 1 ].type, 'missile_diverted' );
    assert.equal( events[ 2 ].type, 'missile_hit' );
    assert.equal( events[ 3 ].type, 'aircraft_destroyed' );
    assert.equal( events[ 4 ].type, 'aircraft_respawned' );
    assert.equal( drainCombatEvents().length, 0 );
}

// --- combatant display names ---
{
    assert.equal( combatantDisplayName( { name: 'Player Ship', userData: { objectClass: 'player' } } ), 'Player' );
    assert.equal( combatantDisplayName( { name: 'Pirate One', userData: {} } ), 'Pirate One' );
    assert.equal( combatantDisplayName( { name: 'Bot Ship', userData: { objectClass: 'bot' } } ), 'Pirate' );
    assert.equal( combatantDisplayName( null ), 'Unknown' );
}

// --- combat log sentences ---
{
    assert.equal(
        formatCombatLogLine( {
            type: 'missile_hit',
            payload: { attackerName: 'Player', defenderName: 'Pirate One', damage: 20 },
        } ),
        'Player missile hits Pirate One doing 20 hull damage'
    );
    assert.equal(
        formatCombatLogLine( {
            type: 'decoy_intercepted',
            payload: { attackerName: 'Player', defenderName: 'Pirate One' },
        } ),
        'Player missile intercepted by Pirate One beacon'
    );
    assert.equal(
        formatCombatLogLine( {
            type: 'aircraft_destroyed',
            payload: { name: 'Pirate One', killerName: 'Player' },
        } ),
        'Pirate One destroyed by Player'
    );
    assert.equal(
        formatCombatLogLine( {
            type: 'aircraft_respawned',
            payload: { name: 'Player', location: 'hangar' },
        } ),
        'Player returned to hangar'
    );
    assert.equal( formatCombatLogLine( { type: 'decoy_expired', payload: {} } ), null );
}

// --- divert during limited turn still respects turn rate ---
{
    let position = vec3( 0, 0, 0 );
    let direction = vec3( 0, 0, -1 );
    // Suddenly seek a decoy 90° off to +X.
    const decoy = vec3( 100, 0, 0 );
    const step = simulateLimitedTurn( {
        position,
        direction,
        target: decoy,
        maxTurnRate: 1.0,
        speed: 100,
        dt: 1 / 60,
    } );
    const turned = Math.acos( Math.max( -1, Math.min( 1, dot( direction, step.direction ) ) ) );
    assert.ok( turned <= 1.0 / 60 + 1e-5, 'diversion turn still capped per frame' );
    assert.ok( step.direction.x > 0, 'should begin yawing toward decoy' );
}

console.log( 'missile_guidance tests passed' );
