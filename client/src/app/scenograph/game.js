/**
 * @name            Game
 * @description     Client bridge between scenograph and shared game simulation.
 *                  Director loads and interprets the simulation as scenery;
 *                  Game wires live runtime I/O into game actors.
 * @namespace       l.scenograph.game
 * @memberof        l.scenograph
 *
 * @todo: v7 Move World simulation ownership and stepping from Director /
 *        scenograph.animate into this class.
 */

import l from '@/helpers/l.js';

export default class Game {

    /**
     * Build the actor bridge bag so BaseActor need not read `l` for clock,
     * missiles, or decoy presentation.
     */
    createActorBridge() {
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
     * Attach the standard client actor bridge to a game actor.
     */
    wireActor( actor ) {
        if ( ! actor || typeof actor.setCombatPorts !== 'function' ) {
            return;
        }
        actor.setCombatPorts( this.createActorBridge() );
    }

}
