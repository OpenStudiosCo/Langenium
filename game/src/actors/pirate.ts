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

    /**
     * Seek a lateral break point so inbound seekers must yaw (exploit turn limits).
     * Fleeing straight away from the missile keeps the craft on the seeker's nose.
     */
    evadeBreak;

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
    /** World units to the side of the craft for an evade break. */
    evadeBreakDistance: number = 240;

    /** Mesh that last damaged this pirate (typically the player). */
    aggroTargetMesh = null;
    /** Combat-time ms until aggro expires. */
    aggroUntil: number = 0;
    /** How long a hit keeps the pirate hunting the aggressor. */
    aggroDurationMs: number = 10000;

    constructor( mesh, scene ) {
        super( mesh, scene );

        this.marker = null;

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

            this.evadeBreak = new YUKA.SeekBehavior( new YUKA.Vector3() );
            this.evadeBreak.active = false;
            this.entity.steering.add( this.evadeBreak );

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
            // Keep pursuit aimed at the live aggressor / player entity.
            if ( targetEntity && this.pursue.evader !== targetEntity ) {
                this.pursue.evader = targetEntity;
            }
            return this.pursue;
        }
        this.pursue = new YUKA.PursuitBehavior( targetEntity, 1 );
        this.pursue.active = false;
        this.entity.steering.add( this.pursue );
        return this.pursue;
    }

    /**
     * Resolve this pirate's own minimap path stroke (not the first bot marker).
     */
    resolveMarker() {
        if ( this.marker && this.marker.isConnected ) {
            return this.marker;
        }

        const map = typeof l !== 'undefined'
            && l.scenograph
            && l.scenograph.overlays
            && l.scenograph.overlays.map;
        const entry = map && map.markers && this.mesh
            ? map.markers[ this.mesh.uuid ]
            : null;
        const path = entry
            && entry.domElement
            && entry.domElement.querySelector( 'svg path' );

        this.marker = path || null;
        return this.marker;
    }

    setMarkerAlert( hostile ) {
        const marker = this.resolveMarker();
        if ( ! marker ) {
            return;
        }
        marker.style.stroke = hostile
            ? 'rgb( 255, 0, 0 )'
            : 'rgb( 255, 255, 0 )';
    }

    /**
     * Called from aircraft damage when this craft is hit. Forces pursuit of the shooter.
     */
    onDamaged( originMesh ) {
        if ( ! originMesh ) {
            return;
        }
        this.aggroTargetMesh = originMesh;
        this.aggroUntil = this.getCombatNow() + this.aggroDurationMs;
    }

    clearAggro() {
        this.aggroTargetMesh = null;
        this.aggroUntil = 0;
    }

    isAggroActive( now ) {
        if ( ! this.aggroTargetMesh || now >= this.aggroUntil ) {
            if ( now >= this.aggroUntil ) {
                this.clearAggro();
            }
            return false;
        }
        // Drop aggro if the aggressor craft is gone or respawning.
        const object = this.aggroTargetMesh.userData && this.aggroTargetMesh.userData.object;
        if ( ! object || object.respawning || this.aggroTargetMesh.visible === false ) {
            this.clearAggro();
            return false;
        }
        return true;
    }

    animate( delta ) {
        super.animate( delta );

        this.updateDefence( delta );
        this.updateCombatSteering();
    }

    /**
     * Shared threat rules: delayed reaction, chance-based decoy, temporary break turn.
     */
    updateDefence( delta ) {
        const now = this.getCombatNow();
        const inbound = this.getIncomingMissiles();
        const threatened = inbound.length > 0;

        if ( ! threatened ) {
            this.threatNoticedAt = 0;
            if ( now > this.evadeUntil && this.evadeBreak ) {
                this.evadeBreak.active = false;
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

        // Evade: break perpendicular to the approach so the seeker must yaw.
        const nearest = this.nearestMissile( inbound );
        if ( nearest && this.evadeBreak ) {
            this.setEvadeBreakTarget( nearest );
            this.evadeBreak.active = true;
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
        const forceDeploy = typeof l !== 'undefined'
            && l.config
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
            const pos = ( missile.userData && missile.userData.object && missile.userData.object.position )
                || missile.position;
            if ( ! pos ) {
                continue;
            }
            const dx = pos.x - this.mesh.position.x;
            const dy = pos.y - this.mesh.position.y;
            const dz = pos.z - this.mesh.position.z;
            const dist = dx * dx + dy * dy + dz * dz;
            if ( dist < bestDist ) {
                bestDist = dist;
                best = missile;
            }
        }
        return best;
    }

    /**
     * Aim SeekBehavior at a point beside the craft relative to the inbound bearing.
     */
    setEvadeBreakTarget( missile ) {
        if ( ! this.evadeBreak || ! missile ) {
            return;
        }
        const mpos = ( missile.userData && missile.userData.object && missile.userData.object.position )
            || missile.position;
        const craft = this.mesh.position;
        const ax = craft.x - mpos.x;
        const az = craft.z - mpos.z;
        const len = Math.hypot( ax, az ) || 1;
        // Perpendicular in XZ (right-hand relative to approach).
        let lx = -az / len;
        let lz = ax / len;
        // Prefer the side that continues the craft's current lateral bias.
        if ( this.entity && this.entity.velocity ) {
            const sideDot = this.entity.velocity.x * lx + this.entity.velocity.z * lz;
            if ( sideDot < 0 ) {
                lx = -lx;
                lz = -lz;
            }
        }
        const dist = this.evadeBreakDistance;
        this.evadeBreak.target.set(
            craft.x + lx * dist,
            craft.y + 35,
            craft.z + lz * dist
        );
    }

    updateCombatSteering() {
        const now = this.getCombatNow();
        if ( now < this.evadeUntil ) {
            // Refresh the break point against the live inbound while evading.
            const inbound = this.getIncomingMissiles();
            const nearest = this.nearestMissile( inbound );
            if ( nearest && this.evadeBreak ) {
                this.setEvadeBreakTarget( nearest );
                this.evadeBreak.active = true;
            }
            return;
        }

        if ( this.evadeBreak ) {
            this.evadeBreak.active = false;
        }

        const player = l.scenograph.actors && l.scenograph.actors.player;
        const playerMesh = player && player.vehicle && player.vehicle.mesh;
        const aggroActive = this.isAggroActive( now );
        const pursueMesh = aggroActive ? this.aggroTargetMesh : playerMesh;

        if ( ! pursueMesh ) {
            if ( this.follow ) {
                this.follow.active = true;
            }
            if ( this.pursue ) {
                this.pursue.active = false;
            }
            this.setMarkerAlert( false );
            return;
        }

        const pursueEntity = pursueMesh.userData.actor
            && pursueMesh.userData.actor.entity;
        if ( ! pursueEntity ) {
            return;
        }

        this.ensurePursue( pursueEntity );

        const canSee = this.entity.vision
            && this.entity.vision.visible( pursueMesh.position ) === true;
        // Aggro bypasses the vision cone so a shot from behind still draws a fight.
        const shouldPursue = aggroActive || canSee;

        // @todo: v7 Figure out a way to signal this to happen without l. global object access
        if ( shouldPursue ) {
            this.pursue.active = true;
            this.follow.active = false;
            this.setMarkerAlert( true );
        }
        else {
            this.pursue.active = false;
            this.follow.active = true;
            this.setMarkerAlert( false );
        }
    }
}
