/**
 * Missile
 *
 * Client presentation only: mesh spawn, pose sync, trails and explosions.
 * Simulation lives on World.missiles (game systems/weapons/missiles).
 */

/**
 * Vendor libs
 */
import * as THREE from 'three';

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';
import { proceduralBuilding, proceduralMetalMaterial2 } from '@/scenograph/materials.js';

export default class Missile {

    // Presentation meshes keyed by MissileProjectile identity.
    presenting;

    // Array of active explosions on the scene
    explosions;

    // THREE.Mesh template
    mesh;

    // The scale of the mesh.
    size;

    constructor() {
        this.ready = false;

        this.size = 10;

        // projectile → mesh
        this.presenting = new Map();

        // Track active explosions.
        this.explosions = [];

    }

    /**
     * Presentation meshes currently on scene (HUD / legacy readers).
     */
    get active() {
        return Array.from( this.presenting.values() );
    }

    async load() {

        const material = proceduralBuilding( {
            uniforms: {
                time        :  { value: 0.0 },
                scale       :  { value: .005 },                                         // Scale
                lacunarity  :  { value: 2.0 },                                          // Lacunarity
                randomness  :  { value: 1.0 },                                          // Randomness
                emitColour1 :  { value: new THREE.Vector4( 0.2, 0.2, 0.2, 0.25 ) },     // Emission gradient colour 1
                emitColour2 :  { value: new THREE.Vector4( 0.158, 1., 1., .9 ) },       // Emission gradient colour 2
                shadowFactor:  { value: 0.03 },
                shadowOffset:  { value: 0.1 },
            }
        } );

        window.missile = {};
        window.missile.outer = material;

        this.mesh = new THREE.Object3D();
        this.mesh.name = 'Missile';
        this.mesh.userData.targetable = false; // @todo: allow shooting at them when guns are introduced
        this.mesh.userData.objectClass = 'missiles';

        this.mesh.add( this.getMissileBody() );

    }

    /**
     * Spawn presentation for a World-launched projectile.
     */
    presentLaunch( projectile, originMesh, originCoords, destMesh, destCoords ) {
        if ( ! projectile || ! this.mesh ) {
            return null;
        }

        const now = l.current_scene.stats.currentTime;
        const newMissile = this.mesh.clone();

        newMissile.userData.created = now;
        newMissile.userData.originMesh = originMesh;
        newMissile.userData.originCoords = originCoords;
        newMissile.userData.destMesh = destMesh;
        newMissile.userData.destCoords = destCoords;
        newMissile.userData.object = projectile;

        projectile.missileMesh = newMissile;

        newMissile.position.x = originCoords.x;
        newMissile.position.y = originCoords.y;
        newMissile.position.z = originCoords.z;

        newMissile.lookAt(
            originCoords.x + projectile.direction.x,
            originCoords.y + projectile.direction.y,
            originCoords.z + projectile.direction.z
        );

        l.current_scene.scene.add( newMissile );
        this.presenting.set( projectile, newMissile );

        newMissile.userData.trail = l.current_scene.effects.trail.createTrail( newMissile, 0, 0, -1.5 );

        return newMissile;
    }

    async loadExplosion( position ) {
        const explosionVideo = document.getElementById( 'explosion' ).cloneNode( true );
        explosionVideo.play();
        explosionVideo.playbackRate = 1.5;

        const texture = new THREE.VideoTexture( explosionVideo );
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set( 16 / 9, 1 );

        const material = new THREE.ShaderMaterial( {
            uniforms: {
                map: { value: texture },
                color: { value: new THREE.Color( 0xffffff ) },
                threshold: { value: 0.55 },
                smoothness: { value: 0.05 },
                rotation: { value: Math.random() * Math.PI - Math.PI * 0.5 }
            },
            vertexShader: `
                uniform float rotation;
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    // Center the rotation
                    vec3 pos = position;
                    float s = sin(rotation);
                    float c = cos(rotation);

                    pos.xy = vec2(
                        c * position.x - s * position.y,
                        s * position.x + c * position.y
                    );

                    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);

                }
            `,
            fragmentShader: `
                uniform sampler2D map;
                uniform vec3 color;
                uniform float threshold;
                uniform float smoothness;
                varying vec2 vUv;

                void main() {
                    vec4 tex = texture2D(map, vUv);
                    float brightness = dot(tex.rgb, vec3(0.299, 0.587, 0.114));

                    // Create smooth alpha edge
                    float alpha = smoothstep(threshold, threshold + smoothness, brightness);

                    vec4 finalColor = vec4(tex.rgb * color, alpha * tex.a);

                    if (finalColor.r < threshold) discard;
                    
                    gl_FragColor = finalColor;
                }
            `,
            transparent: true,
            depthWrite: false
        } );

        const mesh = new THREE.Sprite( material );

        mesh.renderOrder = 999;

        mesh.scale.set( 30, 30, 30 );

        mesh.userData.created = l.current_scene.stats.currentTime;
        mesh.userData.texture = texture;
        mesh.userData.video = explosionVideo;

        mesh.position.copy( position );

        l.current_scene.scene.add( mesh );

        this.explosions.push( mesh );
    }

    getMissileBody() {
        const geometry = new THREE.CapsuleGeometry( 1, 40, 8, 16 );
        const material = proceduralMetalMaterial2( {
            uniforms: {
                scale         :  { value: .75 },                                             // Scale
                lacunarity    :  { value: 2.0 },                                             // Lacunarity
                randomness    :  { value: .5 },                                              // Randomness
            }
        } );
        const capsule = new THREE.Mesh( geometry, material );
        capsule.scale.setScalar( 0.05 );

        capsule.rotation.x = Math.PI / 2;

        return capsule;
    }

    /**
     * Animate hook.
     *
     * This method is called within the main animation loop and
     * therefore must only reference global objects or properties.
     *
     * @method animate
     * @memberof Missile
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate( delta ) {
        const world = l.current_scene && l.current_scene.world;
        const missiles = world && world.missiles;
        const live = missiles && typeof missiles.getActive === 'function'
            ? missiles.getActive()
            : [];

        const liveSet = new Set( live );

        // Pose sync for living seekers.
        for ( let i = 0; i < live.length; i++ ) {
            const projectile = live[ i ];
            let mesh = this.presenting.get( projectile );
            if ( ! mesh && projectile.missileMesh ) {
                mesh = projectile.missileMesh;
                this.presenting.set( projectile, mesh );
            }
            if ( ! mesh ) {
                continue;
            }
            this.applyGuidanceToMesh( mesh );
            if ( mesh.userData.trail ) {
                mesh.userData.trail.update();
            }
        }

        // End presentation for projectiles removed this update.
        if ( missiles && Array.isArray( missiles.lastEnded ) ) {
            for ( let i = 0; i < missiles.lastEnded.length; i++ ) {
                const entry = missiles.lastEnded[ i ];
                this.endPresentation( entry.projectile );
            }
        }

        // Sweep any orphaned meshes no longer in the sim registry.
        const orphans = [];
        for ( const [ projectile, mesh ] of this.presenting.entries() ) {
            if ( ! liveSet.has( projectile ) ) {
                orphans.push( [ projectile, mesh ] );
            }
        }
        for ( let i = 0; i < orphans.length; i++ ) {
            this.endPresentation( orphans[ i ][ 0 ], orphans[ i ][ 1 ] );
        }

        this.presentExplosions();
    }

    /**
     * Copy guidance state onto the Three mesh (local −Z = flight direction).
     */
    applyGuidanceToMesh( missile ) {
        const projectile = missile.userData.object;
        if ( ! projectile || ! projectile.position || ! projectile.direction ) {
            return;
        }
        missile.position.set(
            projectile.position.x,
            projectile.position.y,
            projectile.position.z
        );
        missile.lookAt(
            projectile.position.x + projectile.direction.x,
            projectile.position.y + projectile.direction.y,
            projectile.position.z + projectile.direction.z
        );

        // Keep destMesh in sync for any legacy readers.
        if ( projectile.getSeekMesh ) {
            missile.userData.destMesh = projectile.getSeekMesh();
        }
    }

    endPresentation( projectile, mesh ) {
        if ( projectile && ! this.presenting.has( projectile ) && ! mesh ) {
            return;
        }
        const presentation = mesh || this.presenting.get( projectile );
        if ( ! presentation ) {
            if ( projectile ) {
                this.presenting.delete( projectile );
            }
            return;
        }

        const impact = projectile && projectile.position
            ? projectile.position
            : ( presentation.userData.destMesh
                ? presentation.userData.destMesh.position
                : presentation.position );

        this.presenting.delete( projectile );
        l.current_scene.scene.remove( presentation );
        if ( presentation.userData.trail ) {
            presentation.userData.trail.destroyMesh();
            presentation.userData.trail.deactivate();
        }
        this.loadExplosion(
            new THREE.Vector3( impact.x, impact.y, impact.z )
        );
    }

    presentExplosions() {
        for ( let index = this.explosions.length - 1; index >= 0; index-- ) {
            const explosion = this.explosions[ index ];
            if ( parseFloat( l.current_scene.stats.currentTime ) >= parseFloat( explosion.userData.created ) + 2000 ) {
                l.current_scene.scene.remove( explosion );
                explosion.geometry.dispose();
                explosion.material.uniforms.map.value.dispose();
                explosion.userData.texture.dispose();
                explosion.material.dispose();
                l.current_scene.renderers.webgl.renderLists.dispose();

                explosion.userData.video.pause();
                explosion.userData.video.src = '';
                explosion.userData.video.removeAttribute( 'src' );
                explosion.userData.video.load();

                if ( explosion.userData.video.parentNode ) {
                    explosion.userData.video.parentNode.removeChild( explosion.userData.video );
                }

                this.explosions.splice( index, 1 );
            }
            else {
                explosion.lookAt( l.scenograph.cameras.active.position );

                explosion.material.uniforms.rotation.value *= 0.996;

                if ( parseFloat( l.current_scene.stats.currentTime ) >= parseFloat( explosion.userData.created ) + 500 ) {
                    explosion.scale.x *= 0.996;
                    explosion.scale.y *= 0.996;
                    explosion.scale.z *= 0.996;
                }
            }
        }
    }

}
