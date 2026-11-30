/**
 * Pirate NPC
 *
 * Aggressive pirate that patrols, pursues, and uses shared defensive systems.
 */

import * as YUKA from 'yuka';

import BaseActor from './base';

// Short shuttle along hangar outbound so the bot stays in front of the bay.
const PATROL_FORWARD_EXTENT = 400;

export default class Pirate extends BaseActor {

    follow;

    flee;

    marker;

    path;

    pursue;

    targets;

    /** Ms after first seeing a threat before defence may act (imperfect reaction). */
    defenceReactionMs: number = 350;
    /** Chance to deploy a decoy when reacting to inbound missiles. */
    decoyDeployChance: number = 0.55;
    threatNoticedAt: number = 0;
    lastDefenceAt: number = 0;
    defenceCooldownMs: number = 2200;
    evadeUntil: number = 0;

    constructor( mesh, scene ) {
        super( mesh, scene );

        this.marker = document.querySelector('#map .marker-bot svg path');

        if ( this.type == 'vehicle' ) {
            this.entity.maxSpeed = 400;
            this.entity.setRenderComponent( this.mesh, this.sync );
            this.entity.boundingRadius = 20;
            this.entity.smoother = new YUKA.Smoother( 20 );
            this.entity.rotation.order = 'XYZ';

            this.path = new YUKA.Path();
            this.path.loop = true;

            this.follow = new YUKA.FollowPathBehavior( this.path );
            this.entity.steering.add( this.follow );

            this.flee = new YUKA.FleeBehavior( new YUKA.Vector3(), 180 );
            this.flee.active = false;
            this.entity.steering.add( this.flee );

            this.pursue = null;
            this.targets = new Map();

            // Mesh may still be at the prototype pose; director.loadObject
            // applies scene config then calls repositionPatrol().
            this.repositionPatrol();
        }
    }

    /**
     * Anchor the YUKA entity and patrol on the mesh's current pose.
     * Patrol runs along hangar outbound (same basis as depart) so the bot
     * stays in front of the bay instead of peeling off laterally.
     */
    repositionPatrol() {
        if ( ! this.entity || ! this.path ) {
            return;
        }

        const originX = this.mesh.position.x;
        const originY = this.mesh.position.y;
        const originZ = this.mesh.position.z;
        // Match hangarRoute.depart: outbound is (-sin(y), -cos(y)).
        const heading = this.mesh.rotation.y || 0;
        const forwardX = -Math.sin( heading );
        const forwardZ = -Math.cos( heading );
        const extent = PATROL_FORWARD_EXTENT;

        this.entity.position.set( originX, originY, originZ );

        this.path.clear();
        this.path.add( new YUKA.Vector3( originX, originY, originZ ) );
        this.path.add( new YUKA.Vector3(
            originX + forwardX * extent,
            originY,
            originZ + forwardZ * extent
        ) );
    }

    ensurePursue( targetEntity ) {
        if ( this.pursue ) {
            return this.pursue;
        }
        this.pursue = new YUKA.PursuitBehavior( targetEntity, 1 );
        this.pursue.active = false;
        this.entity.steering.add( this.pursue );
        return this.pursue;
    }

    animate( delta ) {
        super.animate( delta );

        if ( ! this.marker ) {
            this.marker = document.querySelector('#map .marker-bot svg path');
        }

        this.updateDefence( delta );
        this.updateCombatSteering();
    }

    /**
     * Shared threat rules: delayed reaction, chance-based decoy, temporary flee.
     */
    updateDefence( delta ) {
        const now = l.current_scene.stats.currentTime;
        const inbound = this.getIncomingMissiles();
        const threatened = inbound.length > 0;

        if ( ! threatened ) {
            this.threatNoticedAt = 0;
            if ( now > this.evadeUntil && this.flee ) {
                this.flee.active = false;
            }
            return;
        }

        if ( ! this.threatNoticedAt ) {
            this.threatNoticedAt = now;
        }

        if ( now - this.threatNoticedAt < this.defenceReactionMs ) {
            return;
        }

        if ( now - this.lastDefenceAt < this.defenceCooldownMs ) {
            return;
        }

        this.lastDefenceAt = now;

        // Evade: flee from the nearest inbound missile for a short window.
        const nearest = this.nearestMissile( inbound );
        if ( nearest && this.flee ) {
            this.flee.target.set(
                nearest.position.x,
                nearest.position.y,
                nearest.position.z
            );
            this.flee.active = true;
            if ( this.follow ) {
                this.follow.active = false;
            }
            if ( this.pursue ) {
                this.pursue.active = false;
            }
            this.evadeUntil = now + 1600;
        }

        // Decoy: same deploy path as the player; chance avoids perfect defence.
        // Dev override: l.config.settings.forceAiCountermeasures = true
        const forceDeploy = l.config
            && l.config.settings
            && l.config.settings.forceAiCountermeasures;
        if ( forceDeploy || Math.random() <= this.decoyDeployChance ) {
            this.deployCountermeasure();
        }
    }

    nearestMissile( missiles ) {
        let best = null;
        let bestDist = Infinity;
        for ( let i = 0; i < missiles.length; i++ ) {
            const missile = missiles[ i ];
            const dx = missile.position.x - this.mesh.position.x;
            const dy = missile.position.y - this.mesh.position.y;
            const dz = missile.position.z - this.mesh.position.z;
            const dist = dx * dx + dy * dy + dz * dz;
            if ( dist < bestDist ) {
                bestDist = dist;
                best = missile;
            }
        }
        return best;
    }

    updateCombatSteering() {
        const now = l.current_scene.stats.currentTime;
        if ( now < this.evadeUntil ) {
            // Keep flee target on the nearest live inbound missile while evading.
            const inbound = this.getIncomingMissiles();
            const nearest = this.nearestMissile( inbound );
            if ( nearest && this.flee ) {
                this.flee.target.set(
                    nearest.position.x,
                    nearest.position.y,
                    nearest.position.z
                );
            }
            return;
        }

        if ( this.flee ) {
            this.flee.active = false;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        if ( ! player || ! player.vehicle || ! player.vehicle.mesh ) {
            if ( this.follow ) {
                this.follow.active = true;
            }
            if ( this.pursue ) {
                this.pursue.active = false;
            }
            return;
        }

        const playerEntity = player.vehicle.mesh.userData.actor
            && player.vehicle.mesh.userData.actor.entity;
        if ( ! playerEntity ) {
            return;
        }

        this.ensurePursue( playerEntity );

        // @todo: v7 Figure out a way to signal this to happen without l. global object access
        if ( this.entity.vision && this.entity.vision.visible( player.vehicle.mesh.position ) === true ) {
            this.pursue.active = true;
            this.follow.active = false;

            if ( this.marker ) {
                this.marker.style.stroke = 'rgb( 255, 0, 0 )';
            }
        }
        else {
            this.pursue.active = false;
            this.follow.active = true;

            if ( this.marker ) {
                this.marker.style.stroke = 'rgb( 255, 255, 0 )';
            }
        }
    }
}
