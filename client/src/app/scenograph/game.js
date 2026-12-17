/**
 * @name            Game
 * @description     Client bridge between scenograph and shared game simulation.
 *                  Director loads and interprets the simulation as scenery;
 *                  Game wires live runtime I/O into game actors and hosts
 *                  World.update from the client frame loop.
 * @namespace       l.scenograph.game
 * @memberof        l.scenograph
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
                const world = l.current_scene && l.current_scene.world;
                if ( world && world.missiles && typeof world.missiles.getActive === 'function' ) {
                    return world.missiles.getActive() || [];
                }
                return [];
            },
            launchMissile( originMesh, originCoords, destMesh, destCoords ) {
                const world = l.current_scene && l.current_scene.world;
                if ( ! world || ! world.missiles || typeof world.missiles.launch !== 'function' ) {
                    return;
                }

                const now = ( l.current_scene && l.current_scene.stats )
                    ? l.current_scene.stats.currentTime
                    : performance.now();

                const projectile = world.missiles.launch( {
                    originMesh,
                    origin: originCoords,
                    destMesh,
                    dest: destCoords,
                    now,
                } );

                if (
                    projectile
                    && l.scenograph
                    && l.scenograph.objects
                    && l.scenograph.objects.projectiles
                    && l.scenograph.objects.projectiles.missile
                    && typeof l.scenograph.objects.projectiles.missile.presentLaunch === 'function'
                ) {
                    l.scenograph.objects.projectiles.missile.presentLaunch(
                        projectile,
                        originMesh,
                        originCoords,
                        destMesh,
                        destCoords
                    );
                }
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

    /**
     * Animate hook.
     *
     * Hosts game-core World.update on the client frame loop so simulation
     * stays realtime. A future server can call the same World.update from
     * its own tick instead.
     *
     * @method animate
     * @memberof Game
     * @global
     * @note All references within this method should be globally accessible.
     */
    animate( delta ) {
        const world = l.current_scene && l.current_scene.world;
        if ( ! world || typeof world.update !== 'function' ) {
            return;
        }

        world.update( delta );
    }

}
