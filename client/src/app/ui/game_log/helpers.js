/**
 * @name            game_log/helpers
 * @description     Feed capacity and scroll behaviour for the session log
 * @namespace       l.ui.gameLog
 * @memberof        l.ui.gameLog
 */

export const MAX_ENTRIES = 10000;

/**
 * Whether the feed is scrolled near enough to the bottom to keep following.
 */
export function isPinnedToBottom( element ) {
    if ( ! element ) {
        return true;
    }
    const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
    return remaining <= 8;
}

export function scrollToBottom( element ) {
    if ( ! element ) {
        return;
    }
    element.scrollTop = element.scrollHeight;
}
