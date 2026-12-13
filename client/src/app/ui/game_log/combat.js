/**
 * @name            game_log/combat
 * @description     Format and sync game-core combat events into the session log
 * @namespace       l.ui.gameLog
 * @memberof        l.ui.gameLog
 */

import l from '@/helpers/l.js';
import { drainCombatEvents } from '#/game/src/combat/events';
import {
    textPart,
    namePart,
    entryFromParts,
} from '@/ui/game_log/formatting.js';

/**
 * Turn a drained combat event into a rich log entry, or null to skip.
 *
 * @param {{ type: string, payload?: Record<string, unknown> }} event
 * @returns {{ plain: string, parts: Array<{ text: string, emphasize: boolean }> }|null}
 */
export function formatCombatLogEntry( event ) {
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
                return entryFromParts( [
                    namePart( attacker ),
                    textPart( ' missile glanced off ' ),
                    namePart( defender ),
                ] );
            }
            return entryFromParts( [
                namePart( attacker ),
                textPart( ' missile hits ' ),
                namePart( defender ),
                textPart( ' doing ' + damage + ' hull damage' ),
            ] );
        }
        case 'decoy_intercepted':
            return entryFromParts( [
                namePart( attacker ),
                textPart( ' missile intercepted by ' ),
                namePart( defender ),
                textPart( ' beacon' ),
            ] );
        case 'missile_diverted':
            return entryFromParts( [
                namePart( attacker ),
                textPart( ' missile diverted by ' ),
                namePart( defender ),
                textPart( ' beacon' ),
            ] );
        case 'missile_reacquired':
            return entryFromParts( [
                namePart( attacker ),
                textPart( ' missile reacquired ' ),
                namePart( defender ),
            ] );
        case 'missile_expired':
            return entryFromParts( [
                namePart( attacker ),
                textPart( ' missile missed ' ),
                namePart( defender ),
            ] );
        case 'countermeasure_deployed':
            return entryFromParts( [
                namePart( owner ),
                textPart( ' deployed a decoy beacon' ),
            ] );
        case 'aircraft_destroyed': {
            const killer = String( p.killerName || 'Unknown' );
            return entryFromParts( [
                namePart( defender ),
                textPart( ' destroyed by ' ),
                namePart( killer ),
            ] );
        }
        case 'aircraft_respawned':
            if ( p.location === 'hangar' ) {
                return entryFromParts( [
                    namePart( defender ),
                    textPart( ' returned to hangar' ),
                ] );
            }
            return entryFromParts( [
                namePart( defender ),
                textPart( ' respawned' ),
            ] );
        case 'decoy_expired':
            return null;
        default:
            return null;
    }
}

/**
 * Plain-text combat line (tests / diagnostics).
 *
 * @param {{ type: string, payload?: Record<string, unknown> }} event
 * @returns {string|null}
 */
export function formatCombatLogLine( event ) {
    const entry = formatCombatLogEntry( event );
    return entry ? entry.plain : null;
}

/**
 * appendCombatEventsToLog
 *
 * @param {Array} events
 */
export function appendCombatEventsToLog( events ) {
    if ( ! events || ! events.length ) {
        return;
    }
    if ( ! l.ui || ! l.ui.gameLog ) {
        return;
    }

    for ( let i = 0; i < events.length; i++ ) {
        const entry = formatCombatLogEntry( events[ i ] );
        if ( entry ) {
            l.ui.gameLog.appendCombat( entry );
        }
    }
}

/**
 * syncCombatLog
 * Drain the combat event queue into the session log.
 *
 * @returns {Array}
 */
export function syncCombatLog() {
    const events = drainCombatEvents();
    appendCombatEventsToLog( events );

    if (
        events.length > 0
        && l.config
        && l.config.settings
        && l.config.settings.debugCombat
    ) {
        console.debug( '[combat:events]', events.map( ( event ) => ( {
            type: event.type,
            payload: event.payload,
        } ) ) );
    }

    return events;
}
