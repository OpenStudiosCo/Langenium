/**
 * @name            GameLog
 * @description     Session feed for events, combat and dialog; compact overlay is filterable
 * @namespace       l.ui.gameLog
 * @memberof        l.ui
 * @global
 */

import { formatPower } from '#/game/src/items/langeniumCrystal';
import { itemIconUrl } from '@/ui/item_icon.js';

const MAX_ENTRIES = 10000;
const COMPACT_FILTERS = [ 'all', 'events', 'combat' ];
const FILTER_LABELS = {
    all: 'All',
    events: 'Events',
    combat: 'Combat',
};
const FILTER_HINTS = {
    all: 'Showing all',
    events: 'Showing events',
    combat: 'Showing combat',
};
const FILTER_HINT_MS = 1800;

export default class GameLog {

    entries;
    nextId;
    compactRoot;
    compactFeed;
    compactFilterButton;
    compactViewHint;
    viewHintTimer;
    fullRoot;
    fullBody;
    fullTabs;
    stickToBottom;
    activeTab;
    compactFilter;

    constructor() {
        this.entries = [];
        this.nextId = 1;
        this.stickToBottom = true;
        this.activeTab = 'all';
        this.compactFilter = 'all';
        this.viewHintTimer = 0;

        this.compactRoot = document.querySelector( '#game_log' );
        this.compactFeed = this.compactRoot
            ? this.compactRoot.querySelector( '[data-game-log="feed"]' )
            : null;
        this.compactFilterButton = this.compactRoot
            ? this.compactRoot.querySelector( '[data-game-log="filter"]' )
            : null;
        this.compactViewHint = this.compactRoot
            ? this.compactRoot.querySelector( '[data-game-log="view-hint"]' )
            : null;
        this.fullRoot = document.querySelector( '#game_log_full' );
        this.fullBody = this.fullRoot
            ? this.fullRoot.querySelector( '[data-game-log="full"]' )
            : null;
        this.fullTabs = this.fullRoot
            ? this.fullRoot.querySelectorAll( '[data-log-tab]' )
            : [];

        if ( this.compactRoot ) {
            this.compactRoot.addEventListener( 'click', ( event ) => {
                if ( event.target.closest( '[data-action="cycle-log-filter"]' ) ) {
                    this.cycleCompactFilter();
                    return;
                }
                if ( event.target.closest( '[data-action="open-game-log"]' ) ) {
                    this.openFull();
                }
            } );
        }

        if ( this.compactFeed ) {
            this.compactFeed.addEventListener( 'scroll', () => {
                this.stickToBottom = this.isPinnedToBottom( this.compactFeed );
            } );
        }

        if ( this.fullRoot ) {
            this.fullRoot.addEventListener( 'click', ( event ) => {
                const tab = event.target.closest( '[data-log-tab]' );
                if ( tab ) {
                    this.setTab( tab.dataset.logTab );
                    return;
                }
                if ( event.target.closest( '[data-action="close-game-log"]' ) ) {
                    this.hideFull();
                    return;
                }
                if ( ! event.target.closest( '.game_log_full_frame' ) ) {
                    this.hideFull();
                }
            } );
        }

        document.addEventListener( 'keydown', ( event ) => {
            if ( event.key !== 'Escape' || ! this.isFullOpen() ) {
                return;
            }
            event.preventDefault();
            this.hideFull();
        } );

        this.syncCompactFilterButton();
    }

    /**
     * Dialog / narration — modal Messages + All only (not the compact overlay).
     */
    appendText( text ) {
        this.appendMessage( text );
    }

    appendMessage( text ) {
        const trimmed = ( text || '' ).toString().trim();
        if ( ! trimmed ) {
            return;
        }

        this.pushEntry( {
            channel: 'message',
            kind: 'text',
            plain: trimmed,
            build: ( row ) => {
                row.appendChild( document.createTextNode( trimmed ) );
            },
        } );
    }

    /**
     * Normalise a plain string or `{ plain, parts }` rich entry.
     *
     * @param {string|{ plain: string, parts?: Array<{ text: string, emphasize?: boolean }> }} textOrEntry
     * @returns {{ plain: string, parts: Array<{ text: string, emphasize?: boolean }>|null }|null}
     */
    normaliseLogEntry( textOrEntry ) {
        let plain = '';
        let parts = null;

        if ( textOrEntry && typeof textOrEntry === 'object' ) {
            plain = ( textOrEntry.plain || '' ).toString().trim();
            parts = Array.isArray( textOrEntry.parts ) ? textOrEntry.parts : null;
        }
        else {
            plain = ( textOrEntry || '' ).toString().trim();
        }

        if ( ! plain ) {
            return null;
        }

        return { plain, parts };
    }

    /**
     * Build a row from optional emphasis parts (actor names, item labels, etc.).
     */
    buildEmphasisedRow( row, plain, parts ) {
        if ( ! parts || parts.length === 0 ) {
            row.appendChild( document.createTextNode( plain ) );
            return;
        }
        for ( let i = 0; i < parts.length; i++ ) {
            const part = parts[ i ];
            const text = part && part.text != null ? String( part.text ) : '';
            if ( ! text ) {
                continue;
            }
            if ( part.emphasize ) {
                const strong = document.createElement( 'strong' );
                strong.className = 'game_log_emphasis';
                strong.textContent = text;
                row.appendChild( strong );
            }
            else {
                row.appendChild( document.createTextNode( text ) );
            }
        }
    }

    /**
     * Plain gameplay event for the compact overlay and Events / All tabs.
     *
     * @param {string|{ plain: string, parts?: Array<{ text: string, emphasize?: boolean }> }} textOrEntry
     */
    appendEvent( textOrEntry ) {
        const entry = this.normaliseLogEntry( textOrEntry );
        if ( ! entry ) {
            return;
        }

        this.pushEntry( {
            channel: 'event',
            kind: entry.parts ? 'rich' : 'text',
            plain: entry.plain,
            build: ( row ) => {
                this.buildEmphasisedRow( row, entry.plain, entry.parts );
            },
        } );
    }

    /**
     * Combat feed — compact Combat / All filters and Combat / All popup tabs only.
     *
     * @param {string|{ plain: string, parts?: Array<{ text: string, emphasize?: boolean }> }} textOrEntry
     */
    appendCombat( textOrEntry ) {
        const entry = this.normaliseLogEntry( textOrEntry );
        if ( ! entry ) {
            return;
        }

        this.pushEntry( {
            channel: 'combat',
            kind: entry.parts ? 'combat' : 'text',
            plain: entry.plain,
            build: ( row ) => {
                this.buildEmphasisedRow( row, entry.plain, entry.parts );
            },
        } );
    }

    /**
     * Item event with icon, bold qty+name, and optional power / suffix.
     *
     * @param {string} verb e.g. Picked up / Deleted / Transferred
     * @param {object} item inventory item snapshot
     * @param {number} [qty]
     * @param {string} [suffix] trailing plain text (e.g. "to hangar")
     */
    appendItemEvent( verb, item, qty, suffix ) {
        if ( ! item || ! item.name ) {
            return;
        }

        const count = qty === undefined
            ? ( item.qty === undefined ? 1 : Math.max( 1, Math.floor( item.qty ) ) )
            : Math.max( 1, Math.floor( qty ) );
        const emphasis = 'x' + count + ' ' + item.name;
        const power = formatPower( item );
        const iconUrl = itemIconUrl( item );
        const suffixText = suffix ? String( suffix ) : '';

        let plain = verb + ' ' + emphasis;
        if ( power ) {
            plain += ' ' + power;
        }
        if ( suffixText ) {
            plain += ' ' + suffixText;
        }

        this.pushEntry( {
            channel: 'event',
            kind: 'item',
            plain,
            build: ( row ) => {
                row.appendChild( document.createTextNode( verb + ' ' ) );

                if ( iconUrl ) {
                    const icon = document.createElement( 'img' );
                    icon.className = 'game_log_icon';
                    icon.src = iconUrl;
                    icon.alt = '';
                    icon.width = 16;
                    icon.height = 16;
                    icon.style.width = '1em';
                    icon.style.height = '1em';
                    icon.style.maxWidth = '1em';
                    icon.style.maxHeight = '1em';
                    icon.style.objectFit = 'contain';
                    icon.style.verticalAlign = 'baseline';
                    row.appendChild( icon );
                }

                const strong = document.createElement( 'strong' );
                strong.className = 'game_log_emphasis';
                strong.textContent = emphasis;
                row.appendChild( strong );

                if ( power ) {
                    row.appendChild( document.createTextNode( ' ' + power ) );
                }
                if ( suffixText ) {
                    row.appendChild( document.createTextNode( ' ' + suffixText ) );
                }
            },
        } );
    }

    openFull() {
        if ( ! this.fullRoot ) {
            return;
        }
        this.fullRoot.hidden = false;
        // Open on the compact filter when it maps to a popup tab.
        const openTab = this.compactFilter === 'events' || this.compactFilter === 'combat'
            ? this.compactFilter
            : ( this.activeTab || 'all' );
        this.setTab( openTab );
        const close = this.fullRoot.querySelector( '[data-action="close-game-log"]' );
        if ( close ) {
            close.focus();
        }
    }

    hideFull() {
        if ( ! this.fullRoot ) {
            return;
        }
        this.fullRoot.hidden = true;
    }

    isFullOpen() {
        return !! this.fullRoot && ! this.fullRoot.hidden;
    }

    setTab( tab ) {
        const allowed = { all: true, events: true, combat: true, messages: true };
        const next = allowed[ tab ] ? tab : 'all';
        this.activeTab = next;

        for ( const button of this.fullTabs ) {
            const selected = button.dataset.logTab === next;
            button.classList.toggle( 'is-active', selected );
            button.setAttribute( 'aria-selected', selected ? 'true' : 'false' );
        }

        this.renderFull();
    }

    /**
     * Cycle compact feed: All → Events → Combat → All.
     */
    cycleCompactFilter() {
        const index = COMPACT_FILTERS.indexOf( this.compactFilter );
        const next = COMPACT_FILTERS[ ( index + 1 ) % COMPACT_FILTERS.length ];
        this.setCompactFilter( next, true );
    }

    setCompactFilter( filter, announce = false ) {
        const next = COMPACT_FILTERS.includes( filter ) ? filter : 'all';
        this.compactFilter = next;
        this.syncCompactFilterButton();
        this.renderCompact( true );
        if ( announce ) {
            this.announceCompactFilter();
        }
    }

    syncCompactFilterButton() {
        if ( ! this.compactFilterButton ) {
            return;
        }
        const label = FILTER_LABELS[ this.compactFilter ] || 'All';
        this.compactFilterButton.dataset.logFilter = this.compactFilter;
        this.compactFilterButton.title = label;
        this.compactFilterButton.setAttribute(
            'aria-label',
            'Log filter: ' + label + '. Click to cycle'
        );

        const icons = this.compactFilterButton.querySelectorAll( '[data-log-filter-icon]' );
        for ( const icon of icons ) {
            const match = icon.dataset.logFilterIcon === this.compactFilter;
            icon.hidden = ! match;
        }
    }

    /**
     * Brief on-feed notice when the compact filter changes (not a session log entry).
     */
    announceCompactFilter() {
        if ( ! this.compactViewHint ) {
            return;
        }
        const hint = FILTER_HINTS[ this.compactFilter ] || 'Showing all';
        this.compactViewHint.textContent = hint;
        this.compactViewHint.hidden = false;
        this.compactViewHint.classList.remove( 'is-fading' );

        if ( this.viewHintTimer ) {
            clearTimeout( this.viewHintTimer );
        }
        this.viewHintTimer = setTimeout( () => {
            this.compactViewHint.classList.add( 'is-fading' );
            this.viewHintTimer = setTimeout( () => {
                this.compactViewHint.hidden = true;
                this.compactViewHint.classList.remove( 'is-fading' );
                this.viewHintTimer = 0;
            }, 280 );
        }, FILTER_HINT_MS );
    }

    matchesCompactFilter( entry ) {
        if ( this.compactFilter === 'events' ) {
            return entry.channel === 'event';
        }
        if ( this.compactFilter === 'combat' ) {
            return entry.channel === 'combat';
        }
        return entry.channel === 'event' || entry.channel === 'combat';
    }

    /**
     * Compact feed follows session chrome — hidden on title / boot, shown in-game.
     */
    setVisible( visible ) {
        if ( ! this.compactRoot ) {
            return;
        }
        this.compactRoot.hidden = ! visible;
        if ( ! visible ) {
            this.hideFull();
        }
    }

    /**
     * Wipe the session feed so the next playthrough starts empty.
     */
    clear() {
        this.entries = [];
        this.nextId = 1;
        this.stickToBottom = true;
        this.compactFilter = 'all';
        this.activeTab = 'all';
        if ( this.viewHintTimer ) {
            clearTimeout( this.viewHintTimer );
            this.viewHintTimer = 0;
        }
        if ( this.compactViewHint ) {
            this.compactViewHint.hidden = true;
            this.compactViewHint.classList.remove( 'is-fading' );
        }
        this.syncCompactFilterButton();

        if ( this.compactFeed ) {
            this.compactFeed.textContent = '';
        }
        if ( this.fullBody ) {
            this.fullBody.textContent = '';
        }

        this.hideFull();
    }

    pushEntry( spec ) {
        let channel = 'event';
        if ( spec.channel === 'message' ) {
            channel = 'message';
        }
        else if ( spec.channel === 'combat' ) {
            channel = 'combat';
        }

        const entry = {
            id: this.nextId++,
            channel,
            kind: spec.kind,
            plain: spec.plain,
            build: spec.build,
            at: Date.now(),
        };

        this.entries.push( entry );
        if ( this.entries.length > MAX_ENTRIES ) {
            this.entries.splice( 0, this.entries.length - MAX_ENTRIES );
            this.renderCompact( true );
            if ( this.isFullOpen() ) {
                this.renderFull();
            }
            return;
        }

        if ( this.matchesCompactFilter( entry ) ) {
            this.appendRow( this.compactFeed, entry, true );
        }
        if ( this.isFullOpen() && this.matchesTab( entry, this.activeTab ) ) {
            this.appendRow( this.fullBody, entry, false );
            this.scrollToBottom( this.fullBody );
        }
    }

    matchesTab( entry, tab ) {
        if ( tab === 'all' ) {
            return true;
        }
        if ( tab === 'messages' ) {
            return entry.channel === 'message';
        }
        if ( tab === 'combat' ) {
            return entry.channel === 'combat';
        }
        // Events is session events only — combat has its own tab.
        return entry.channel === 'event';
    }

    renderCompact( force ) {
        if ( ! this.compactFeed ) {
            return;
        }
        const pin = force || this.stickToBottom;
        this.compactFeed.textContent = '';
        for ( const entry of this.entries ) {
            if ( ! this.matchesCompactFilter( entry ) ) {
                continue;
            }
            this.appendRow( this.compactFeed, entry, false );
        }
        if ( pin ) {
            this.scrollToBottom( this.compactFeed );
            this.stickToBottom = true;
        }
    }

    renderFull() {
        if ( ! this.fullBody ) {
            return;
        }
        this.fullBody.textContent = '';
        for ( const entry of this.entries ) {
            if ( ! this.matchesTab( entry, this.activeTab ) ) {
                continue;
            }
            this.appendRow( this.fullBody, entry, false );
        }
        this.scrollToBottom( this.fullBody );
    }

    appendRow( host, entry, autoScroll ) {
        if ( ! host || ! entry || ! entry.build ) {
            return;
        }

        const row = document.createElement( 'p' );
        row.className = 'game_log_entry';
        row.dataset.logId = String( entry.id );
        row.dataset.logChannel = entry.channel;
        entry.build( row );
        host.appendChild( row );

        if ( autoScroll && ( host !== this.compactFeed || this.stickToBottom ) ) {
            this.scrollToBottom( host );
        }
    }

    isPinnedToBottom( element ) {
        if ( ! element ) {
            return true;
        }
        const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
        return remaining <= 8;
    }

    scrollToBottom( element ) {
        if ( ! element ) {
            return;
        }
        element.scrollTop = element.scrollHeight;
    }

}
