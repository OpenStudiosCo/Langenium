/**
 * @name            game_log/formatting
 * @description     Rich text parts and DOM row builders for log entries
 * @namespace       l.ui.gameLog
 * @memberof        l.ui.gameLog
 */

import { formatPower } from '#/game/src/items/langeniumCrystal';
import { itemIconUrl } from '@/ui/item_icon.js';

export function textPart( text ) {
    return { text: String( text ), emphasize: false };
}

export function namePart( name ) {
    return { text: String( name ), emphasize: true };
}

export function joinPlain( parts ) {
    let plain = '';
    for ( let i = 0; i < parts.length; i++ ) {
        plain += parts[ i ].text;
    }
    return plain;
}

export function entryFromParts( parts ) {
    return {
        plain: joinPlain( parts ),
        parts,
    };
}

/**
 * Normalise a plain string or `{ plain, parts }` rich entry.
 *
 * @param {string|{ plain: string, parts?: Array<{ text: string, emphasize?: boolean }> }} textOrEntry
 * @returns {{ plain: string, parts: Array<{ text: string, emphasize?: boolean }>|null }|null}
 */
export function normaliseLogEntry( textOrEntry ) {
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
export function buildEmphasisedRow( row, plain, parts ) {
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
 * Shape an inventory item event into plain text plus a row builder.
 *
 * @param {string} verb e.g. Picked up / Deleted / Transferred
 * @param {object} item inventory item snapshot
 * @param {number} [qty]
 * @param {string} [suffix] trailing plain text (e.g. "to hangar")
 * @returns {{ plain: string, build: function }|null}
 */
export function shapeItemEvent( verb, item, qty, suffix ) {
    if ( ! item || ! item.name ) {
        return null;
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

    return {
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
    };
}
