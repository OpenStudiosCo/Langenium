/**
 * @name            game_log/filters
 * @description     Compact filter and full-log tab vocabulary
 * @namespace       l.ui.gameLog
 * @memberof        l.ui.gameLog
 */

export const COMPACT_FILTERS = [ 'all', 'events', 'combat' ];

export const FILTER_LABELS = {
    all: 'All',
    events: 'Events',
    combat: 'Combat',
};

export const FILTER_HINTS = {
    all: 'Showing all',
    events: 'Showing events',
    combat: 'Showing combat',
};

export const FILTER_HINT_MS = 1800;

export const FULL_TABS = {
    all: true,
    events: true,
    combat: true,
    messages: true,
};

/**
 * Compact overlay shows events and combat only (not dialog messages).
 */
export function matchesCompactFilter( entry, filter ) {
    if ( filter === 'events' ) {
        return entry.channel === 'event';
    }
    if ( filter === 'combat' ) {
        return entry.channel === 'combat';
    }
    return entry.channel === 'event' || entry.channel === 'combat';
}

/**
 * Full dialog tabs: All, Events, Combat, Messages.
 * Events is session events only — combat has its own tab.
 */
export function matchesTab( entry, tab ) {
    if ( tab === 'all' ) {
        return true;
    }
    if ( tab === 'messages' ) {
        return entry.channel === 'message';
    }
    if ( tab === 'combat' ) {
        return entry.channel === 'combat';
    }
    return entry.channel === 'event';
}

export function nextCompactFilter( current ) {
    const index = COMPACT_FILTERS.indexOf( current );
    return COMPACT_FILTERS[ ( index + 1 ) % COMPACT_FILTERS.length ];
}

export function normaliseCompactFilter( filter ) {
    return COMPACT_FILTERS.includes( filter ) ? filter : 'all';
}

export function normaliseFullTab( tab ) {
    return FULL_TABS[ tab ] ? tab : 'all';
}
