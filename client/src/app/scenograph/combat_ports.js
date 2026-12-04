/**
 * @name            combat_ports
 * @description     Wire game-actor combat I/O from the client composition root.
 * @memberof        l.scenograph
 */

import l from '@/helpers/l.js';

/**
 * Ports so BaseActor does not read `l` for clock, missiles, or decoy meshes.
 */
export function createCombatPorts() {
    return {
        now() {
            if ( l.current_scene && l.current_scene.stats ) {
                return l.current_scene.stats.currentTime;
            }
            return performance.now();
        },
        activeMissiles() {
            if (
                l.scenograph
                && l.scenograph.objects
                && l.scenograph.objects.projectiles
                && l.scenograph.objects.projectiles.missile
            ) {
                return l.scenograph.objects.projectiles.missile.active || [];
            }
            return [];
        },
        presentDecoy( decoy ) {
            if (
                l.scenograph
                && l.scenograph.objects
                && l.scenograph.objects.projectiles
                && l.scenograph.objects.projectiles.decoy
            ) {
                l.scenograph.objects.projectiles.decoy.present( decoy );
            }
        },
        disposeDecoy( decoy ) {
            if (
                decoy
                && l.scenograph
                && l.scenograph.objects
                && l.scenograph.objects.projectiles
                && l.scenograph.objects.projectiles.decoy
            ) {
                l.scenograph.objects.projectiles.decoy.disposeDecoy( decoy );
            }
        },
        forceAiCountermeasures() {
            return !!(
                l.config
                && l.config.settings
                && l.config.settings.forceAiCountermeasures
            );
        },
    };
}

/**
 * Attach standard client combat ports to a game actor.
 */
export function wireActorCombatPorts( actor ) {
    if ( ! actor || typeof actor.setCombatPorts !== 'function' ) {
        return;
    }
    actor.setCombatPorts( createCombatPorts() );
}
