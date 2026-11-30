/**
 * @name            combat_log
 * @description     Format game-core combat events into game-log lines
 * @namespace       l.ui
 * @memberof        l.ui
 */

/**
 * Turn a drained combat event into a session-log sentence, or null to skip.
 *
 * @param {{ type: string, payload?: Record<string, unknown> }} event
 * @returns {string|null}
 */
export function formatCombatLogLine( event ) {
    if ( ! event || ! event.type ) {
        return null;
    }

    const p = event.payload || {};
    const attacker = String( p.attackerName || 'Unknown' );
    const defender = String( p.defenderName || p.name || 'Unknown' );
    const owner = String( p.ownerName || defender );

    switch ( event.type ) {
        case 'missile_hit': {
            const damage = Math.max( 0, Math.floor( Number( p.damage ) || 0 ) );
            if ( damage <= 0 ) {
                return attacker + ' missile glanced off ' + defender;
            }
            return attacker + ' missile hits ' + defender + ' doing ' + damage + ' hull damage';
        }
        case 'decoy_intercepted':
            return attacker + ' missile intercepted by ' + defender + ' beacon';
        case 'missile_diverted':
            return attacker + ' missile diverted by ' + defender + ' beacon';
        case 'missile_reacquired':
            return attacker + ' missile reacquired ' + defender;
        case 'missile_expired':
            return attacker + ' missile missed ' + defender;
        case 'countermeasure_deployed':
            return owner + ' deployed a decoy beacon';
        case 'aircraft_destroyed': {
            const killer = String( p.killerName || 'Unknown' );
            return defender + ' destroyed by ' + killer;
        }
        case 'aircraft_respawned':
            if ( p.location === 'hangar' ) {
                return defender + ' returned to hangar';
            }
            return defender + ' respawned';
        case 'decoy_expired':
            return null;
        default:
            return null;
    }
}

/**
 * Append formatted combat lines to the session game log.
 *
 * @param {Array} events
 */
export function appendCombatEventsToLog( events ) {
    if ( ! events || ! events.length ) {
        return;
    }
    if ( typeof l === 'undefined' || ! l.ui || ! l.ui.gameLog ) {
        return;
    }

    for ( let i = 0; i < events.length; i++ ) {
        const line = formatCombatLogLine( events[ i ] );
        if ( line ) {
            l.ui.gameLog.appendCombat( line );
        }
    }
}
