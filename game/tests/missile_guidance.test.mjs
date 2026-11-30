/**
 * Integration checks against real game-core guidance and countermeasure modules.
 *
 * Run from game/: node --experimental-strip-types tests/missile_guidance.test.mjs
 */

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const href = ( rel ) => pathToFileURL( path.join( root, rel ) ).href;

const { rotateToward, vec3, normalize, dot, distance, sub } = await import(
    href( 'src/combat/vectors.ts' )
);
const { DEFAULT_MISSILE_CONFIG } = await import( href( 'src/combat/missileConfig.ts' ) );
const {
    clearCombatEvents,
    drainCombatEvents,
    emitCombatEvent,
} = await import( href( 'src/combat/events.ts' ) );
const { combatantDisplayName } = await import( href( 'src/combat/naming.ts' ) );
const {
    missileEligibleForDivert,
    isHostileMissile,
    missilesTargeting,
} = await import( href( 'src/combat/threats.ts' ) );
const MissileProjectile = ( await import( href( 'src/objects/projectiles/missile.ts' ) ) ).default;
const DecoyBeacon = ( await import( href( 'src/objects/projectiles/decoyBeacon.ts' ) ) ).default;
const Countermeasures = ( await import( href( 'src/systems/countermeasures.ts' ) ) ).default;

// Log formatting lives in the client; imported here only to assert event→line contracts.
const clientRoot = path.resolve( root, '../client/src/app/ui' );
const { formatCombatLogLine } = await import(
    pathToFileURL( path.join( clientRoot, 'combat_log.js' ) ).href
);

function meshAt( x, y, z, extras = {} ) {
    return {
        position: { x, y, z },
        rotation: { y: 0 },
        uuid: extras.uuid || ( 'mesh-' + Math.random().toString( 16 ).slice( 2 ) ),
        name: extras.name || '',
        userData: {
            objectClass: extras.objectClass || '',
            object: extras.object || { standing: extras.standing ?? 0 },
            ...( extras.userData || {} ),
        },
    };
}

function wrapMissile( projectile, originMesh, destMesh ) {
    const wrapper = {
        uuid: 'missile-' + Math.random().toString( 16 ).slice( 2 ),
        position: {
            get x() { return projectile.position.x; },
            get y() { return projectile.position.y; },
            get z() { return projectile.position.z; },
        },
        userData: {
            object: projectile,
            originMesh,
            destMesh,
        },
    };
    projectile.missileMesh = wrapper;
    return wrapper;
}

function stepUntil( projectile, { dt = 1 / 60, maxSteps = 600, start = 0, until } ) {
    let now = start;
    let last = { expired: false, reacquired: false };
    for ( let i = 0; i < maxSteps; i++ ) {
        now += dt * 1000;
        last = projectile.simulate( dt, now );
        // Match client: skip fuse after lifetime expiry so both events cannot fire.
        let hit = false;
        if ( ! last.expired ) {
            [ hit ] = projectile.hitCalculation();
        }
        if ( until( { now, hit, ...last, projectile } ) ) {
            return { now, hit, ...last, steps: i + 1 };
        }
        if ( last.expired ) {
            return { now, hit: false, ...last, steps: i + 1 };
        }
    }
    return { now, hit: false, ...last, steps: maxSteps };
}

clearCombatEvents();

// --- rotateToward respects max turn (vector primitive) ---
{
    const from = vec3( 0, 0, -1 );
    const to = vec3( 0, 0, 1 );
    const stepped = rotateToward( from, to, 0.5 );
    const angle = Math.acos( Math.max( -1, Math.min( 1, dot( from, normalize( stepped ) ) ) ) );
    assert.ok( angle <= 0.5 + 1e-5 );
    assert.ok( angle > 0.45 );
}

// --- MissileProjectile cannot reverse in one frame ---
{
    const target = meshAt( 0, 0, 100 );
    const missile = new MissileProjectile( null, { maxTurnRate: DEFAULT_MISSILE_CONFIG.maxTurnRate } );
    missile.launch( vec3( 0, 0, 0 ), vec3( 0, 0, -1 ), target, 0 );
    missile.simulate( 1 / 60, 1000 / 60 );
    const facingDot = dot( missile.direction, normalize( vec3( 0, 0, 1 ) ) );
    assert.ok( facingDot < 0.5, 'missile must not fully reverse in one frame' );
}

// --- overshoot then yaw back (real simulate loop) ---
{
    const target = meshAt( 40, 0, -40 );
    const missile = new MissileProjectile( null, {
        maxTurnRate: 1.4,
        maxSpeed: 120,
        minSpeed: 120,
        boostMs: 1,
        trackRange: 5000,
        lifetimeMs: 20000,
        hitRadius: 1,
    } );
    missile.launch( vec3( 0, 0, -80 ), vec3( 0, 0, -1 ), target, 0 );
    const beforeDot = dot( missile.direction, normalize( sub( target.position, missile.position ) ) );
    for ( let t = 0; t < 90; t++ ) {
        missile.simulate( 1 / 60, ( t + 1 ) * ( 1000 / 60 ) );
    }
    const afterDot = dot( missile.direction, normalize( sub( target.position, missile.position ) ) );
    assert.ok( afterDot > beforeDot + 0.15, 'seeker should yaw toward target after overshoot' );
}

// --- successful diversion toward a decoy ---
{
    clearCombatEvents();
    const defender = meshAt( 0, 0, 0, { name: 'Pirate One', standing: 0 } );
    const attacker = meshAt( 0, 0, 500, { name: 'Player', standing: 1, objectClass: 'player' } );
    const missile = new MissileProjectile( null, {
        maxTurnRate: 2.5,
        maxSpeed: 80,
        minSpeed: 80,
        boostMs: 1,
        trackRange: 5000,
        lifetimeMs: 20000,
        hitRadius: 6,
    } );
    missile.launch( vec3( 0, 0, 200 ), vec3( 0, 0, -1 ), defender, 0 );
    const wrapper = wrapMissile( missile, attacker, defender );

    const cm = new Countermeasures( defender, {
        decoy: { lifetimeMs: 8000, divertRange: 900, ejectSpeed: 40 },
    } );
    const deploy = cm.deploy( 100, [ wrapper ] );
    assert.ok( deploy, 'decoy should deploy' );
    assert.ok( deploy.diverted >= 1, 'inbound hostile should divert' );
    assert.equal( missile.decoy, deploy.decoy );

    const beforeX = Math.abs( missile.direction.x );
    for ( let t = 0; t < 30; t++ ) {
        deploy.decoy.simulate( 1 / 60 );
        missile.simulate( 1 / 60, 100 + ( t + 1 ) * ( 1000 / 60 ) );
    }
    assert.ok( Math.abs( missile.direction.x ) > beforeX, 'missile should yaw toward ejected decoy' );

    const events = drainCombatEvents();
    assert.ok( events.some( ( e ) => e.type === 'countermeasure_deployed' ) );
    assert.ok( events.some( ( e ) => e.type === 'missile_diverted' ) );
}

// --- decoy collision neutralises the missile ---
{
    clearCombatEvents();
    const defender = meshAt( 0, 0, 0, { name: 'Pirate One' } );
    const attacker = meshAt( 0, 0, 100, { name: 'Player', objectClass: 'player', standing: 1 } );
    const missile = new MissileProjectile( null, {
        maxTurnRate: 10,
        maxSpeed: 200,
        minSpeed: 200,
        boostMs: 1,
        trackRange: 5000,
        lifetimeMs: 20000,
        hitRadius: 8,
    } );
    // Start near an already-created decoy for a deterministic intercept.
    const decoy = new DecoyBeacon(
        'decoy-hit',
        vec3( 0, 0, -30 ),
        vec3( 0, 0, 0 ),
        defender,
        0,
        { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 0 }
    );
    missile.launch( vec3( 0, 0, 0 ), vec3( 0, 0, -1 ), defender, 0 );
    wrapMissile( missile, attacker, defender );
    assert.equal( missile.divertTo( decoy, 10 ), true );

    const result = stepUntil( missile, {
        start: 10,
        until: ( { hit } ) => hit,
    } );
    assert.equal( result.hit, true );
    assert.equal( decoy.expired, true );
    const interceptEvents = drainCombatEvents();
    assert.ok( interceptEvents.some( ( e ) => e.type === 'decoy_intercepted' ) );
    assert.equal(
        interceptEvents.some( ( e ) => e.type === 'decoy_expired' ),
        false,
        'intercept must not emit decoy_expired'
    );

    // Countermeasures.update must not emit decoy_expired for an intercepted beacon.
    const cm = new Countermeasures( defender, {
        decoy: { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 0 },
    } );
    cm.decoys = [ decoy ];
    clearCombatEvents();
    const removed = cm.update( result.now + 16, 1 / 60 );
    assert.equal( removed.length, 1 );
    assert.equal( cm.decoys.length, 0 );
    assert.equal(
        drainCombatEvents().some( ( e ) => e.type === 'decoy_expired' ),
        false,
        'update after intercept must not emit decoy_expired'
    );
}

// --- decoy expiration → reacquire original target ---
{
    clearCombatEvents();
    const defender = meshAt( 0, 0, -100, { name: 'Pirate One' } );
    const attacker = meshAt( 0, 0, 100, { standing: 1 } );
    const missile = new MissileProjectile( null, {
        maxTurnRate: 1.5,
        maxSpeed: 60,
        minSpeed: 60,
        boostMs: 1,
        trackRange: 5000,
        lifetimeMs: 20000,
        hitRadius: 5,
    } );
    missile.launch( vec3( 0, 0, 0 ), vec3( 0, 0, -1 ), defender, 0 );
    wrapMissile( missile, attacker, defender );

    const decoy = new DecoyBeacon(
        'decoy-short',
        vec3( 80, 0, -20 ),
        vec3( 10, 0, 0 ),
        defender,
        0,
        { lifetimeMs: 200, divertRange: 900, ejectSpeed: 10 }
    );
    missile.divertTo( decoy, 0 );
    assert.ok( missile.decoy );

    let reacquired = false;
    for ( let t = 0; t < 40; t++ ) {
        const step = missile.simulate( 1 / 60, ( t + 1 ) * ( 1000 / 60 ) );
        if ( step.reacquired ) {
            reacquired = true;
            break;
        }
    }
    assert.equal( reacquired, true );
    assert.equal( missile.decoy, null );
    assert.equal( missile.seekMesh, defender );
    assert.ok( drainCombatEvents().some( ( e ) => e.type === 'missile_reacquired' ) );
}

// --- hostile-only diversion ---
{
    const defender = meshAt( 0, 0, 0, { standing: 0, name: 'Pirate One' } );
    const friend = meshAt( 0, 0, 50, { standing: 0, name: 'Ally' } );
    const foe = meshAt( 0, 0, 50, { standing: 1, name: 'Player', objectClass: 'player' } );

    const friendly = new MissileProjectile();
    friendly.launch( vec3( 0, 0, 100 ), vec3( 0, 0, -1 ), defender, 0 );
    const friendlyWrap = wrapMissile( friendly, friend, defender );

    const hostile = new MissileProjectile();
    hostile.launch( vec3( 0, 0, 120 ), vec3( 0, 0, -1 ), defender, 0 );
    const hostileWrap = wrapMissile( hostile, foe, defender );

    assert.equal( isHostileMissile( friendlyWrap, defender ), false );
    assert.equal( isHostileMissile( hostileWrap, defender ), true );

    const cm = new Countermeasures( defender, {
        decoy: { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 30 },
    } );
    const deploy = cm.deploy( 50, [ friendlyWrap, hostileWrap ] );
    assert.ok( deploy );
    assert.equal( friendly.decoy, null, 'friendly missile must not divert' );
    assert.ok( hostile.decoy, 'hostile missile should divert' );
}

// --- outside divert range remains unaffected ---
{
    const defender = meshAt( 0, 0, 0 );
    const attacker = meshAt( 0, 0, 2000, { standing: 1 } );
    const missile = new MissileProjectile();
    missile.launch( vec3( 0, 0, 2000 ), vec3( 0, 0, -1 ), defender, 0 );
    const wrapper = wrapMissile( missile, attacker, defender );

    const cm = new Countermeasures( defender, {
        decoy: { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 20 },
    } );
    const deploy = cm.deploy( 10, [ wrapper ] );
    assert.ok( deploy );
    assert.equal( deploy.diverted, 0 );
    assert.equal( missile.decoy, null );
    assert.equal(
        missileEligibleForDivert( missile.position, deploy.decoy.position, 900, true, true ),
        false
    );
}

// --- multiple inbound missiles divert ---
{
    const defender = meshAt( 0, 0, 0, { standing: 0 } );
    const attacker = meshAt( 0, 0, 400, { standing: 1 } );
    const wraps = [];
    for ( let i = 0; i < 3; i++ ) {
        const m = new MissileProjectile();
        m.launch( vec3( ( i - 1 ) * 20, 0, 150 ), vec3( 0, 0, -1 ), defender, 0 );
        wraps.push( wrapMissile( m, attacker, defender ) );
    }
    const cm = new Countermeasures( defender, {
        decoy: { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 25 },
    } );
    const deploy = cm.deploy( 20, wraps );
    assert.equal( deploy.diverted, 3 );
}

// --- charges and cooldown ---
{
    const defender = meshAt( 0, 0, 0 );
    const cm = new Countermeasures( defender, {
        maxCharges: 2,
        cooldownMs: 1000,
        decoy: { lifetimeMs: 100, divertRange: 50, ejectSpeed: 10 },
    } );
    assert.equal( cm.canDeploy( 0 ), true );
    assert.ok( cm.deploy( 0, [] ) );
    assert.equal( cm.charges, 1 );
    assert.equal( cm.canDeploy( 100 ), false, 'cooldown should block' );
    assert.equal( cm.canDeploy( 1000 ), true );
    assert.ok( cm.deploy( 1000, [] ) );
    assert.equal( cm.charges, 0 );
    assert.equal( cm.canDeploy( 5000 ), false, 'no charges left' );
    cm.resetCharges();
    assert.equal( cm.charges, 2 );
    assert.equal( cm.decoys.length, 0 );
}

// --- resetCharges expires live decoys for disposal ---
{
    clearCombatEvents();
    const defender = meshAt( 0, 0, 0 );
    const attacker = meshAt( 0, 0, 100, { standing: 1 } );
    const missile = new MissileProjectile();
    missile.launch( vec3( 0, 0, 80 ), vec3( 0, 0, -1 ), defender, 0 );
    const wrapper = wrapMissile( missile, attacker, defender );

    const cm = new Countermeasures( defender, {
        decoy: { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 20 },
    } );
    const deploy = cm.deploy( 0, [ wrapper ] );
    assert.ok( deploy );
    assert.ok( missile.decoy );
    assert.equal( cm.decoys.length, 1 );

    const abandoned = cm.resetCharges();
    assert.equal( abandoned.length, 1 );
    assert.equal( abandoned[ 0 ].expired, true );
    assert.equal( cm.decoys.length, 0 );
    assert.equal( cm.charges, cm.config.maxCharges );
    assert.equal(
        drainCombatEvents().some( ( e ) => e.type === 'decoy_expired' ),
        false,
        'death cleanup must not emit decoy_expired'
    );

    // Next simulate reacquires once the abandoned decoy is expired.
    const step = missile.simulate( 1 / 60, 100 );
    assert.equal( step.reacquired, true );
    assert.equal( missile.decoy, null );
}

// --- decoy update cleans expired beacons ---
{
    clearCombatEvents();
    const defender = meshAt( 0, 0, 0 );
    const cm = new Countermeasures( defender, {
        decoy: { lifetimeMs: 50, divertRange: 100, ejectSpeed: 5 },
    } );
    cm.deploy( 0, [] );
    assert.equal( cm.decoys.length, 1 );
    const expired = cm.update( 100, 1 / 60 );
    assert.equal( expired.length, 1 );
    assert.equal( cm.decoys.length, 0 );
    assert.ok( drainCombatEvents().some( ( e ) => e.type === 'decoy_expired' ) );
}

// --- missile lifetime emits expired (miss) ---
{
    clearCombatEvents();
    const target = meshAt( 0, 0, -1000 );
    const missile = new MissileProjectile( null, {
        lifetimeMs: 100,
        maxSpeed: 10,
        minSpeed: 10,
        boostMs: 1,
        trackRange: 50,
    } );
    missile.launch( vec3( 0, 0, 0 ), vec3( 0, 0, -1 ), target, 0 );
    wrapMissile( missile, meshAt( 0, 0, 10, { name: 'Player', objectClass: 'player' } ), target );
    const end = missile.simulate( 1 / 60, 150 );
    assert.equal( end.expired, true );
    assert.ok( drainCombatEvents().some( ( e ) => e.type === 'missile_expired' ) );
}

// --- diverted seekers remain a latent threat to the original target ---
{
    const defender = meshAt( 0, 0, 0, { standing: 0 } );
    const attacker = meshAt( 0, 0, 100, { standing: 1 } );
    const missile = new MissileProjectile();
    missile.launch( vec3( 0, 0, 80 ), vec3( 0, 0, -1 ), defender, 0 );
    const wrapper = wrapMissile( missile, attacker, defender );

    assert.equal( missilesTargeting( defender, [ wrapper ] ).length, 1 );

    const decoy = new DecoyBeacon(
        'latent',
        vec3( 40, 0, 0 ),
        vec3( 0, 0, 0 ),
        defender,
        0,
        { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 0 }
    );
    assert.equal( missile.divertTo( decoy, 10 ), true );
    assert.equal(
        missilesTargeting( defender, [ wrapper ] ).length,
        1,
        'diverted missile should still threaten the original target'
    );

    missile.simulate( 1 / 60, 6000 );
    assert.equal( missile.decoy, null );
    assert.equal( missilesTargeting( defender, [ wrapper ] ).length, 1 );
}

// --- turn limit during diversion (real projectile) ---
{
    const defender = meshAt( 0, 0, -50 );
    const missile = new MissileProjectile( null, {
        maxTurnRate: 1.0,
        maxSpeed: 100,
        minSpeed: 100,
        boostMs: 1,
        trackRange: 5000,
        lifetimeMs: 20000,
    } );
    missile.launch( vec3( 0, 0, 0 ), vec3( 0, 0, -1 ), defender, 0 );
    const decoy = new DecoyBeacon(
        'side',
        vec3( 100, 0, 0 ),
        vec3( 0, 0, 0 ),
        defender,
        0,
        { lifetimeMs: 5000, divertRange: 900, ejectSpeed: 0 }
    );
    missile.divertTo( decoy, 0 );
    const before = { ...missile.direction };
    missile.simulate( 1 / 60, 20 );
    const turned = Math.acos( Math.max( -1, Math.min( 1, dot( before, missile.direction ) ) ) );
    assert.ok( turned <= 1.0 / 60 + 1e-5 );
    assert.ok( missile.direction.x > 0 );
}

// --- combat naming + log formatting ---
{
    assert.equal( combatantDisplayName( { name: 'Player Ship', userData: { objectClass: 'player' } } ), 'Player' );
    assert.equal( combatantDisplayName( { name: 'Pirate One', userData: {} } ), 'Pirate One' );
    assert.equal(
        formatCombatLogLine( {
            type: 'missile_hit',
            payload: { attackerName: 'Player', defenderName: 'Pirate One', damage: 20 },
        } ),
        'Player missile hits Pirate One doing 20 hull damage'
    );
    assert.equal(
        formatCombatLogLine( {
            type: 'missile_reacquired',
            payload: { attackerName: 'Player', defenderName: 'Pirate One' },
        } ),
        'Player missile reacquired Pirate One'
    );
    assert.equal(
        formatCombatLogLine( {
            type: 'missile_expired',
            payload: { attackerName: 'Player', defenderName: 'Pirate One' },
        } ),
        'Player missile missed Pirate One'
    );
    assert.equal( formatCombatLogLine( { type: 'decoy_expired', payload: {} } ), null );
}

// --- event type discrimination ---
{
    clearCombatEvents();
    emitCombatEvent( 'countermeasure_deployed', {} );
    emitCombatEvent( 'missile_diverted', {} );
    emitCombatEvent( 'missile_reacquired', {} );
    emitCombatEvent( 'decoy_intercepted', {} );
    emitCombatEvent( 'missile_expired', {} );
    const types = drainCombatEvents().map( ( e ) => e.type );
    assert.deepEqual( types, [
        'countermeasure_deployed',
        'missile_diverted',
        'missile_reacquired',
        'decoy_intercepted',
        'missile_expired',
    ] );
}

console.log( 'missile_guidance tests passed' );
