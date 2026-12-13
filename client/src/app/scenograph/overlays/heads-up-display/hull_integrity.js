/***
 * @name            Hull Integrity
 * @description     Shared helpers for displaying aircraft hull integrity meters.
 * @namespace       l.scenograph.overlays.hud
 * @memberof        l.scenograph.overlays.hud
 */

export const DEFAULT_MAX_HIT_POINTS = 100;

/**
 * Clamped hull fill ratio for an aircraft game object.
 *
 * @param {object|null} object Aircraft object with hitPoints.
 * @param {number} [maxHitPoints=DEFAULT_MAX_HIT_POINTS]
 * @returns {number} 0..1
 */
export function hullRatio( object, maxHitPoints = DEFAULT_MAX_HIT_POINTS ) {
    if ( ! object || typeof object.hitPoints !== 'number' ) {
        return 0;
    }

    let max = maxHitPoints > 0 ? maxHitPoints : DEFAULT_MAX_HIT_POINTS;
    return Math.max( 0, Math.min( 1, object.hitPoints / max ) );
}

/**
 * Sync a segment-track hull meter from an aircraft object.
 *
 * Expects meter markup with `.seg` children and an optional `.pct` readout.
 * Applies severity classes and a brief `damaged` flash when hitPoints drop.
 *
 * @param {HTMLElement|null} meterEl Root meter element (e.g. `.fuel-row.hull` or `.hull-meter`).
 * @param {object|null} object Aircraft object with hitPoints.
 * @param {number|null|undefined} previousHitPoints Value from the previous sync.
 * @param {number} [maxHitPoints=DEFAULT_MAX_HIT_POINTS]
 * @returns {number} Current hitPoints for the next frame comparison.
 */
export function syncHullMeter( meterEl, object, previousHitPoints, maxHitPoints = DEFAULT_MAX_HIT_POINTS ) {
    if ( ! meterEl ) {
        return typeof previousHitPoints === 'number' ? previousHitPoints : 0;
    }

    let hitPoints = object && typeof object.hitPoints === 'number' ? object.hitPoints : 0;
    let ratio = hullRatio( object, maxHitPoints );
    let pct = Math.round( ratio * 100 );
    let segments = meterEl.querySelectorAll( '.seg' );
    let lit = Math.round( ratio * segments.length );
    let i = 0;
    let pctElement = meterEl.querySelector( '.pct' );

    for ( i = 0; i < segments.length; i++ ) {
        segments[ i ].classList.toggle( 'on', i < lit );
    }

    if ( pctElement ) {
        pctElement.textContent = pct + '%';
    }

    meterEl.classList.remove( 'healthy', 'wounded', 'critical' );
    if ( ratio > 0.6 ) {
        meterEl.classList.add( 'healthy' );
    }
    else if ( ratio > 0.3 ) {
        meterEl.classList.add( 'wounded' );
    }
    else {
        meterEl.classList.add( 'critical' );
    }

    if (
        typeof previousHitPoints === 'number'
        && hitPoints < previousHitPoints
    ) {
        // Restart the flash animation when fresh damage arrives.
        meterEl.classList.remove( 'damaged' );
        void meterEl.offsetWidth;
        meterEl.classList.add( 'damaged' );
    }

    return hitPoints;
}

/**
 * Reset a hull meter to an empty critical state.
 *
 * @param {HTMLElement|null} meterEl
 */
export function clearHullMeter( meterEl ) {
    if ( ! meterEl ) {
        return;
    }

    let segments = meterEl.querySelectorAll( '.seg' );
    let i = 0;
    let pctElement = meterEl.querySelector( '.pct' );

    for ( i = 0; i < segments.length; i++ ) {
        segments[ i ].classList.remove( 'on' );
    }

    if ( pctElement ) {
        pctElement.textContent = '0%';
    }

    meterEl.classList.remove( 'healthy', 'wounded', 'damaged' );
    meterEl.classList.add( 'critical' );
}
