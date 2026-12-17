/**
 * @name            combat
 * @description     Shared presentation helpers for combat overlays (HUD, sensors, map, scanners).
 * @namespace       l.helpers
 * @memberof        l.helpers
 */

import l from '@/helpers/l.js';

/** Minimap / sensors standing colours (hex). */
export const COLOUR_DEFAULT = 0x00ff00;
export const COLOUR_HOSTILE = 0xff0000;

/**
 * Object-class → minimap / sensors icon key.
 * Keep in sync with `#map_icons` template symbols.
 */
export const OBJECT_ICONS = {
    bot: 'aircraft',
    cargoShip: 'ship',
    city: 'structure',
    extractors: 'structure',
    hangar: 'structure',
    missiles: 'aircraft',
    player: 'aircraft',
    refinery: 'structure',
    decoy: 'special',
};

/**
 * Structures shown as contacts / ghosts on sensors (includes hangar).
 * Flight raycast solids omit hangar — see structure_collision.js.
 */
export const STRUCTURE_CONTACT_CLASSES = new Set( [
    'city',
    'extractors',
    'hangar',
    'refinery',
    'structure',
] );

export function getPlayerMesh() {
    return l.scenograph.actors
        && l.scenograph.actors.player
        && l.scenograph.actors.player.vehicle
        && l.scenograph.actors.player.vehicle.mesh;
}

export function getPlayerShip() {
    const mesh = getPlayerMesh();
    return mesh && mesh.userData && mesh.userData.object
        ? mesh.userData.object
        : null;
}

/**
 * Distance in metres from the player to a mesh, or null without a player mesh.
 */
export function distanceToPlayer( mesh, playerMesh = getPlayerMesh() ) {
    if ( ! mesh || ! playerMesh ) {
        return null;
    }
    return mesh.position.distanceTo( playerMesh.position );
}

/**
 * Vertical hint threshold: 2× player YUKA bounding radius (fallback 40).
 */
export function altitudeHintThreshold( playerMesh = getPlayerMesh() ) {
    const radius = playerMesh
        && playerMesh.userData
        && playerMesh.userData.actor
        && playerMesh.userData.actor.entity
        && playerMesh.userData.actor.entity.boundingRadius;
    if ( typeof radius === 'number' && radius > 0 ) {
        return radius * 2;
    }
    return 40;
}

/**
 * Whether a mesh is clearly above or below the player: 'above', 'below',
 * or '' when level (within the hint threshold) or there is no player mesh.
 */
export function altitudeDirection( mesh, playerMesh = getPlayerMesh() ) {
    if ( ! mesh || ! playerMesh ) {
        return '';
    }
    const deltaY = mesh.position.y - playerMesh.position.y;
    const threshold = altitudeHintThreshold( playerMesh );
    if ( deltaY > threshold ) {
        return 'above';
    }
    if ( deltaY < -threshold ) {
        return 'below';
    }
    return '';
}

/**
 * Flight floor / ocean surface convention in the sim.
 */
export function getWaterSurfaceY() {
    const water = l.current_scene
        && l.current_scene.objects
        && l.current_scene.objects.ocean
        && l.current_scene.objects.ocean.water;
    if ( water && typeof water.position.y === 'number' ) {
        return water.position.y;
    }
    return 1;
}

export function formatCombatDistance( meters ) {
    if ( meters > 1000 ) {
        return ( Math.round( meters / 10 ) / 100 ) + 'km';
    }
    return Math.round( meters ) + 'm';
}

/** Overlay contact label (mesh name, else objectClass). */
export function contactDisplayName( mesh ) {
    if ( ! mesh ) {
        return 'Unknown';
    }
    if ( mesh.name ) {
        return mesh.name;
    }
    if ( mesh.userData && mesh.userData.objectClass ) {
        return mesh.userData.objectClass;
    }
    return 'Unknown';
}

export function factionRelativeTo( playerObject, targetObject ) {
    if ( ! targetObject || ! targetObject.hasOwnProperty( 'standing' ) ) {
        return 'Unknown';
    }

    if (
        playerObject
        && playerObject.hasOwnProperty( 'standing' )
        && targetObject.standing === playerObject.standing
    ) {
        return 'Friendly';
    }

    if ( targetObject.standing === 0 ) {
        return 'Neutral';
    }

    return 'Hostile';
}

export function factionColour( playerObject, targetObject ) {
    if ( factionRelativeTo( playerObject, targetObject ) === 'Hostile' ) {
        return COLOUR_HOSTILE;
    }
    return COLOUR_DEFAULT;
}

/**
 * Hostile craft the player can lock (has hull, opposing or unknown standing).
 */
export function isHostileLockable( targetMesh, playerMesh = getPlayerMesh() ) {
    const object = targetMesh
        && targetMesh.userData
        && targetMesh.userData.object;
    if ( ! object || typeof object.hitPoints !== 'number' ) {
        return false;
    }

    const playerObject = playerMesh
        && playerMesh.userData
        && playerMesh.userData.object;
    if (
        playerObject
        && object.hasOwnProperty( 'standing' )
        && object.standing === playerObject.standing
    ) {
        return false;
    }

    return true;
}

export function objectIconName( objectClass ) {
    return OBJECT_ICONS[ objectClass ] || 'aircraft';
}

/**
 * Load SVG markup from `#templates #map_icons`.
 *
 * @param {string[]} [names] Icon class names to extract; defaults to contact icons.
 * @returns {Record<string, string>}
 */
export function loadMapIcons( names = [ 'aircraft', 'ship', 'special', 'structure' ] ) {
    const icons = {};
    const template = document.querySelector( '#templates #map_icons' );
    if ( ! template ) {
        return icons;
    }
    const host = document.createElement( 'div' );
    host.innerHTML = template.innerHTML;
    for ( let i = 0; i < names.length; i++ ) {
        const name = names[ i ];
        const node = host.querySelector( '.' + name );
        if ( node ) {
            icons[ name ] = node.innerHTML;
        }
    }
    return icons;
}
