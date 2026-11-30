/**
 * Lightweight combat event queue for HUD, game log and diagnostics.
 * Game core emits; client drains each frame.
 */

export type CombatEventType =
    | 'countermeasure_deployed'
    | 'missile_diverted'
    | 'missile_reacquired'
    | 'decoy_intercepted'
    | 'decoy_expired'
    | 'missile_hit'
    | 'missile_expired'
    | 'aircraft_destroyed'
    | 'aircraft_respawned';

export type CombatEvent = {
    type: CombatEventType;
    at: number;
    payload: Record<string, unknown>;
};

const MAX_EVENTS = 64;
const queue: CombatEvent[] = [];

export function emitCombatEvent(
    type: CombatEventType,
    payload: Record<string, unknown> = {},
    at: number = 0
): void {
    queue.push( { type, at, payload } );
    while ( queue.length > MAX_EVENTS ) {
        queue.shift();
    }
}

/** Remove and return all queued events. */
export function drainCombatEvents(): CombatEvent[] {
    if ( queue.length === 0 ) {
        return [];
    }
    return queue.splice( 0, queue.length );
}

/** Peek without clearing (dev diagnostics). */
export function peekCombatEvents(): CombatEvent[] {
    return queue.slice();
}

export function clearCombatEvents(): void {
    queue.length = 0;
}
