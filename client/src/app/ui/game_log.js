/**
 * @name            GameLog
 * @description     Session feed for events, combat and dialog; compact overlay is filterable
 * @namespace       l.ui.gameLog
 * @memberof        l.ui
 * @global
 */

import l from '@/helpers/l.js';
import {
    MAX_ENTRIES,
    isPinnedToBottom,
    scrollToBottom,
} from '@/ui/game_log/helpers.js';
import {
    normaliseLogEntry,
    buildEmphasisedRow,
    shapeItemEvent,
} from '@/ui/game_log/formatting.js';
import {
    FILTER_LABELS,
    FILTER_HINTS,
    FILTER_HINT_MS,
    matchesCompactFilter,
    matchesTab,
    nextCompactFilter,
    normaliseCompactFilter,
    normaliseFullTab,
} from '@/ui/game_log/filters.js';
import { syncCombatLog } from '@/ui/game_log/combat.js';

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
                this.stickToBottom = isPinnedToBottom( this.compactFeed );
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
     * Plain gameplay event for the compact overlay and Events / All tabs.
     *
     * @param {string|{ plain: string, parts?: Array<{ text: string, emphasize?: boolean }> }} textOrEntry
     */
    appendEvent( textOrEntry ) {
        const entry = normaliseLogEntry( textOrEntry );
        if ( ! entry ) {
            return;
        }

        this.pushEntry( {
            channel: 'event',
            kind: entry.parts ? 'rich' : 'text',
            plain: entry.plain,
            build: ( row ) => {
                buildEmphasisedRow( row, entry.plain, entry.parts );
            },
        } );
    }

    /**
     * Combat feed — compact Combat / All filters and Combat / All popup tabs only.
     *
     * @param {string|{ plain: string, parts?: Array<{ text: string, emphasize?: boolean }> }} textOrEntry
     */
    appendCombat( textOrEntry ) {
        const entry = normaliseLogEntry( textOrEntry );
        if ( ! entry ) {
            return;
        }

        this.pushEntry( {
            channel: 'combat',
            kind: entry.parts ? 'combat' : 'text',
            plain: entry.plain,
            build: ( row ) => {
                buildEmphasisedRow( row, entry.plain, entry.parts );
            },
        } );
    }

    /**
     * Update hook.
     *
     * This method is called within the UI setInterval updater, allowing
     * HTML content to be updated at different rate than the 3D frame rate.
     *
     * Syncs combat events into the log and forwards the batch to the HUD for alerts.
     *
     * @method update
     * @memberof GameLog
     * @global
     * @note All references within this method should be globally accessible.
    **/
    update() {
        const events = syncCombatLog();
        const hud = l.scenograph
            && l.scenograph.overlays
            && l.scenograph.overlays.hud;

        if ( ! hud || typeof hud.presentCombatAlert !== 'function' ) {
            return;
        }

        const now = ( l.current_scene && l.current_scene.stats )
            ? l.current_scene.stats.currentTime
            : Date.now();
        hud.presentCombatAlert( events, now );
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
        const shaped = shapeItemEvent( verb, item, qty, suffix );
        if ( ! shaped ) {
            return;
        }

        this.pushEntry( {
            channel: 'event',
            kind: 'item',
            plain: shaped.plain,
            build: shaped.build,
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
        const next = normaliseFullTab( tab );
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
        this.setCompactFilter( nextCompactFilter( this.compactFilter ), true );
    }

    setCompactFilter( filter, announce = false ) {
        this.compactFilter = normaliseCompactFilter( filter );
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

        if ( matchesCompactFilter( entry, this.compactFilter ) ) {
            this.appendRow( this.compactFeed, entry, true );
        }
        if ( this.isFullOpen() && matchesTab( entry, this.activeTab ) ) {
            this.appendRow( this.fullBody, entry, false );
            scrollToBottom( this.fullBody );
        }
    }

    renderCompact( force ) {
        if ( ! this.compactFeed ) {
            return;
        }
        const pin = force || this.stickToBottom;
        this.compactFeed.textContent = '';
        for ( const entry of this.entries ) {
            if ( ! matchesCompactFilter( entry, this.compactFilter ) ) {
                continue;
            }
            this.appendRow( this.compactFeed, entry, false );
        }
        if ( pin ) {
            scrollToBottom( this.compactFeed );
            this.stickToBottom = true;
        }
    }

    renderFull() {
        if ( ! this.fullBody ) {
            return;
        }
        this.fullBody.textContent = '';
        for ( const entry of this.entries ) {
            if ( ! matchesTab( entry, this.activeTab ) ) {
                continue;
            }
            this.appendRow( this.fullBody, entry, false );
        }
        scrollToBottom( this.fullBody );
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
            scrollToBottom( host );
        }
    }

}
