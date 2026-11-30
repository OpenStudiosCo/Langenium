/***
 * @name            Decoy Beacon
 * @description     Client presentation for defensive decoy beacons.
 * @namespace       l.scenograph.objects.projectiles.decoy
 * @memberof        l.scenograph.objects.projectiles
 */

import * as THREE from 'three';
import l from '@/helpers/l.js';

export default class Decoy {

    active;

    constructor() {
        this.active = [];
    }

    /**
     * Create a compact energy-beacon presentation and bind it to the game decoy.
     */
    present( decoy ) {
        if ( ! decoy || decoy.mesh ) {
            return decoy;
        }

        const root = new THREE.Object3D();
        root.name = 'DecoyBeacon';
        root.userData.objectClass = 'decoy';
        root.userData.targetable = false;
        root.userData.decoy = decoy;
        root.position.set( decoy.position.x, decoy.position.y, decoy.position.z );

        // Compact luminous core (not a screen-space sprite — those read as squares).
        const core = new THREE.Mesh(
            new THREE.SphereGeometry( 0.55, 10, 10 ),
            new THREE.MeshBasicMaterial( {
                color: 0xffe08a,
                transparent: true,
                opacity: 0.95,
                depthWrite: false,
            } )
        );
        root.add( core );

        // Inner glow shell.
        const shell = new THREE.Mesh(
            new THREE.SphereGeometry( 1.05, 10, 10 ),
            new THREE.MeshBasicMaterial( {
                color: 0xffaa33,
                transparent: true,
                opacity: 0.28,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            } )
        );
        root.add( shell );

        // Expanding interference ring in the beacon's "up" plane.
        const ring = new THREE.Mesh(
            new THREE.RingGeometry( 0.7, 0.95, 24 ),
            new THREE.MeshBasicMaterial( {
                color: 0x88ddff,
                transparent: true,
                opacity: 0.55,
                depthWrite: false,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
            } )
        );
        ring.rotation.x = Math.PI / 2;
        root.add( ring );

        root.userData.core = core;
        root.userData.shell = shell;
        root.userData.ring = ring;
        root.userData.pulsePhase = Math.random() * Math.PI * 2;
        root.userData.lastAttractAt = 0;

        decoy.mesh = root;
        l.current_scene.scene.add( root );
        this.active.push( decoy );

        // Short deployment trail while the beacon ejects.
        if ( l.current_scene.effects && l.current_scene.effects.trail ) {
            decoy.trail = l.current_scene.effects.trail.createTrail( root, 0, 0, 0 );
        }

        // Point already-diverted missiles at the presentation mesh.
        const missiles = l.scenograph.objects.projectiles.missile.active || [];
        for ( let i = 0; i < missiles.length; i++ ) {
            const projectile = missiles[ i ].userData.object;
            if ( projectile && projectile.decoy === decoy ) {
                missiles[ i ].userData.destMesh = root;
                projectile.seekMesh = root;
            }
        }

        return decoy;
    }

    disposeDecoy( decoy ) {
        if ( ! decoy ) {
            return;
        }
        if ( decoy.trail ) {
            try {
                decoy.trail.destroyMesh();
                decoy.trail.deactivate();
            }
            catch ( e ) {}
            decoy.trail = null;
        }
        if ( decoy.mesh ) {
            l.current_scene.scene.remove( decoy.mesh );
            decoy.mesh.traverse( ( child ) => {
                if ( child.geometry ) {
                    child.geometry.dispose();
                }
                if ( child.material ) {
                    child.material.dispose();
                }
            } );
            decoy.mesh = null;
        }
        this.active = this.active.filter( ( entry ) => entry !== decoy );
    }

    animate( delta ) {
        const now = l.current_scene.stats.currentTime;
        const dt = typeof delta === 'number' && delta > 0 ? delta : ( 1 / 60 );

        for ( let i = this.active.length - 1; i >= 0; i-- ) {
            const decoy = this.active[ i ];
            if ( ! decoy.isAlive( now ) ) {
                this.disposeDecoy( decoy );
                continue;
            }

            const mesh = decoy.mesh;
            if ( ! mesh ) {
                continue;
            }

            // Follow game-core drift position.
            mesh.position.set( decoy.position.x, decoy.position.y, decoy.position.z );

            const age = decoy.age( now ) / 1000;
            const phase = ( mesh.userData.pulsePhase || 0 ) + age * 3.2;
            const breath = 0.92 + 0.08 * Math.sin( phase );

            if ( mesh.userData.core ) {
                mesh.userData.core.scale.setScalar( breath );
            }
            if ( mesh.userData.shell ) {
                mesh.userData.shell.material.opacity = 0.18 + 0.14 * Math.sin( phase * 1.3 );
            }

            // Expanding interference ring (loops).
            if ( mesh.userData.ring ) {
                const ringT = ( age % 1.4 ) / 1.4;
                const ringScale = 1 + ringT * 4.5;
                mesh.userData.ring.scale.set( ringScale, ringScale, ringScale );
                mesh.userData.ring.material.opacity = 0.55 * ( 1 - ringT );
            }

            // Distinct flash when a missile locks onto this decoy.
            if ( decoy.attractPulseAt && decoy.attractPulseAt !== mesh.userData.lastAttractAt ) {
                mesh.userData.lastAttractAt = decoy.attractPulseAt;
                mesh.userData.attractFlashUntil = now + 420;
            }
            if ( mesh.userData.attractFlashUntil && now < mesh.userData.attractFlashUntil ) {
                const flash = ( mesh.userData.attractFlashUntil - now ) / 420;
                if ( mesh.userData.shell ) {
                    mesh.userData.shell.material.opacity = 0.25 + 0.55 * flash;
                    mesh.userData.shell.scale.setScalar( 1 + 0.8 * flash );
                }
                if ( mesh.userData.core ) {
                    mesh.userData.core.material.color.setHex( 0xffffff );
                }
            }
            else if ( mesh.userData.core ) {
                mesh.userData.core.material.color.setHex( 0xffe08a );
                if ( mesh.userData.shell ) {
                    mesh.userData.shell.scale.setScalar( 1 );
                }
            }

            if ( decoy.trail && decoy.trail.update ) {
                decoy.trail.update();
            }
        }
    }

}
