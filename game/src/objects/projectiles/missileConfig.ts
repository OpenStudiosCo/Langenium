/**
 * Configurable missile guidance and warhead parameters.
 *
 * Tracking-range / turn-rate knobs are ready for ammunition modifiers in #67.
 */

export type MissileConfig = {
    damagePoints: number;
    hitRadius: number;
    lifetimeMs: number;
    /** Coast / boost speeds in world units per second. */
    minSpeed: number;
    maxSpeed: number;
    /** Time from launch to reach maxSpeed. */
    boostMs: number;
    /** Maximum heading change rate while seeking (radians per second). */
    maxTurnRate: number;
    /**
     * Maximum distance at which the seeker will actively track.
     * Beyond this the missile coasts on its last heading.
     */
    trackRange: number;
};

/**
 * Defaults tuned so sharp aircraft turns can force an overshoot,
 * while straight-line targets remain vulnerable.
 *
 * Speeds map from the legacy per-frame values (~1–5 u/frame at 60 FPS).
 */
export const DEFAULT_MISSILE_CONFIG: MissileConfig = {
    damagePoints: 20,
    hitRadius: 5,
    lifetimeMs: 10000,
    minSpeed: 60,
    maxSpeed: 300,
    boostMs: 2000,
    maxTurnRate: 1.85,
    trackRange: 2500,
};
