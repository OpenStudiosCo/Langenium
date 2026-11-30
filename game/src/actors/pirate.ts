/**
 * Pirate NPC
 *
 * Defines an aggressive pirate NPC that attacks nearby aircraft.
 */

import * as YUKA from 'yuka';

import BaseActor from './base';

// Short shuttle along hangar outbound so the bot stays in front of the bay.
const PATROL_FORWARD_EXTENT = 400;

export default class Pirate extends BaseActor {

    follow;

    marker;

    path;

    targets;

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

    animate( delta ) {
        super.animate( delta );

        if ( ! this.marker ) {
            this.marker = document.querySelector('#map .marker-bot svg path');
        }

        // @todo: v7 Figure out a way to signal this to happen without l. global object access
        for (let actor in l.scenograph.actors.getAll()) {
            if ( this.targets.size < l.scenograph.actors.size ) {
                this.targets.set(actor.name, actor);
                let pursue = new YUKA.PursuitBehavior( actor.vehicle.mesh.userData.actor.entity, 1 );
                pursue.active = false;
                this.entity.steering.add( pursue );
            }

            // @todo: v7 Figure out a way to signal this to happen without l. global object access
            if ( this.entity.vision.visible( actor.vehicle.mesh.position ) === true ) {
                this.pursue.active = true;
                this.follow.active = false;

                if ( this.marker )
                    this.marker.style.stroke = 'rgb( 255, 0, 0 )';
            } else {
                this.pursue.active = false;
                this.follow.active = true;

                if ( this.marker )
                    this.marker.style.stroke = 'rgb( 255, 255, 0 )';
            }
        }


    }
}
