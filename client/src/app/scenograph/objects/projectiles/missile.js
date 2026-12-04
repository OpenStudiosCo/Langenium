/**
 * Missile
 *
 * Client presentation and lifecycle: simulate tick, live registry, mesh disposal.
 * Guidance, damage and seeker identity stay in the game core
 * (`divertTo` / `resumeOriginalTarget` / `getSeekMesh`).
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

import MissileProjectile from '#/game/src/objects/projectiles/missile';
import { vec3, normalize, sub } from '#/game/src/combat/vectors';

export default class Missile {

    // Array of active missiles on the scene
    active;

    // Array of active explosions on the scene
    explosions;

    // THREE.Mesh
    mesh;

    // The scale of the mesh.
    size;

    constructor() {
        this.ready = false;

        this.size = 10;

        // Setup active missile array.
        this.active = [];

        // Track active explosions.
        this.explosions = [];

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

        this.mesh.add(this.getMissileBody());

    }

    async targetLost( targetMeshUuid ) {

        // Iterate backwards so splices in animateMissileEnd stay stable.
        for ( let index = l.scenograph.objects.projectiles.missile.active.length - 1; index >= 0; index-- ) {
            const missile = l.scenograph.objects.projectiles.missile.active[ index ];
            const projectile = missile.userData.object;
            const seekingUuid = projectile && projectile.getSeekMesh && projectile.getSeekMesh()
                ? projectile.getSeekMesh().uuid
                : ( missile.userData.destMesh && missile.userData.destMesh.uuid );
            if ( seekingUuid == targetMeshUuid || ( projectile && projectile.originalTargetMesh && projectile.originalTargetMesh.uuid == targetMeshUuid && ! projectile.decoy ) ) {
                l.scenograph.objects.projectiles.missile.animateMissileEnd( missile, index );
            }
        }
    }

    async loadExplosion( position ) {
        const explosionVideo = document.getElementById( 'explosion' ).cloneNode(true);
        explosionVideo.play();
        explosionVideo.playbackRate = 1.5;

        const texture = new THREE.VideoTexture( explosionVideo );
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set( 16/9, 1 );

        const material = new THREE.ShaderMaterial({
            uniforms: {
                map: { value: texture },
                color: { value: new THREE.Color(0xffffff) },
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
        });

        const mesh = new THREE.Sprite( material );

        mesh.renderOrder = 999;

        mesh.scale.set( 30, 30, 30 );

        mesh.userData.created = l.current_scene.stats.currentTime;
        mesh.userData.texture = texture;
        mesh.userData.video = explosionVideo;

        mesh.position.copy( position );

        l.current_scene.scene.add( mesh );

        l.scenograph.objects.projectiles.missile.explosions.push( mesh );
    }

    /**
     * Fires a missile at a target.
     *
     * @param {*} originMesh Missile origin mesh
     * @param {*} originCoords Missile origin coordinates (at time of firing)
     * @param {*} destMesh Missile destination mesh (for collision detection)
     * @param {*} destCoords Destination coordinates for flight path
     */
    async fireMissile( originMesh, originCoords, destMesh, destCoords ) {
        let newMissile = l.scenograph.objects.projectiles.missile.mesh.clone();
        const now = l.current_scene.stats.currentTime;

        // Attach metas.
        newMissile.userData.created = now;
        newMissile.userData.originMesh = originMesh;
        newMissile.userData.originCoords = originCoords;
        newMissile.userData.destMesh = destMesh;
        newMissile.userData.destCoords = destCoords;
        newMissile.userData.object = new MissileProjectile( newMissile );

        // Set starting position
        newMissile.position.x = originCoords.x;
        newMissile.position.y = originCoords.y;
        newMissile.position.z = originCoords.z;

        const origin = vec3( originCoords.x, originCoords.y, originCoords.z );
        const dest = vec3( destCoords.x, destCoords.y, destCoords.z );
        let initialDir = normalize( sub( dest, origin ) );
        newMissile.userData.object.launch( origin, initialDir, destMesh, now );

        // Align mesh local −Z with flight direction.
        newMissile.lookAt(
            origin.x + initialDir.x,
            origin.y + initialDir.y,
            origin.z + initialDir.z
        );

        // Add missile to the scene
        l.current_scene.scene.add(newMissile);

        // Add missile to the active missiles array (for animation etc)
        l.scenograph.objects.projectiles.missile.active.push( newMissile );

        // Add a trail to the missile.
        newMissile.userData.trail = l.current_scene.effects.trail.createTrail( newMissile, 0, 0, -1.5 );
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
        const destroyedTargets = new Set();
        const now = l.current_scene.stats.currentTime;
        const dt = typeof delta === 'number' && delta > 0 ? delta : ( 1 / 60 );
        const ending = [];

        // @todo: v7: This has to be simulated on the server somehow..
        for ( let index = 0; index < l.scenograph.objects.projectiles.missile.active.length; index++ ) {
            const missile = l.scenograph.objects.projectiles.missile.active[ index ];
            const projectile = missile.userData.object;

            const sim = projectile.simulate( dt, now );
            l.scenograph.objects.projectiles.missile.applyGuidanceToMesh( missile );

            // Lifetime expiry already resolved the missile — do not also fuse.
            let hit = false;
            let targetDestroyed = false;
            if ( ! sim.expired ) {
                [ hit, targetDestroyed ] = projectile.hitCalculation();
            }

            if ( targetDestroyed && projectile.originalTargetMesh ) {
                destroyedTargets.add( projectile.originalTargetMesh.uuid );
            }

            if ( sim.expired || hit ) {
                ending.push( { missile, index, hit } );
            }
            else if ( missile.userData.trail ) {
                missile.userData.trail.update();
            }
        }

        // End from the back so indices stay valid.
        for ( let i = ending.length - 1; i >= 0; i-- ) {
            const entry = ending[ i ];
            const liveIndex = l.scenograph.objects.projectiles.missile.active.indexOf( entry.missile );
            if ( liveIndex >= 0 ) {
                l.scenograph.objects.projectiles.missile.animateMissileEnd( entry.missile, liveIndex );
            }
        }

        // Destroy remaining missiles still headed at killed aircraft.
        destroyedTargets.forEach( ( uuid ) => {
            l.scenograph.objects.projectiles.missile.targetLost( uuid );
        } );

        for ( let index = l.scenograph.objects.projectiles.missile.explosions.length - 1; index >= 0; index-- ) {
            const explosion = l.scenograph.objects.projectiles.missile.explosions[ index ];
            if ( parseFloat( l.current_scene.stats.currentTime ) >= parseFloat( explosion.userData.created ) + 2000 ) {
                l.current_scene.scene.remove( explosion );
                explosion.geometry.dispose();
                explosion.material.uniforms.map.value.dispose();
                explosion.userData.texture.dispose();
                explosion.material.dispose();
                l.current_scene.renderers.webgl.renderLists.dispose();

                explosion.userData.video.pause();
                explosion.userData.video.src = '';
                explosion.userData.video.removeAttribute('src');
                explosion.userData.video.load();

                if (explosion.userData.video.parentNode) explosion.userData.video.parentNode.removeChild(explosion.userData.video);

                l.scenograph.objects.projectiles.missile.explosions.splice( index, 1 );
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

    /**
     * Copy guidance state onto the Three mesh (local −Z = flight direction).
     */
    applyGuidanceToMesh( missile ) {
        const projectile = missile.userData.object;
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
    }

    animateMissileEnd( missile, activeIndex ) {
        const impact = missile.userData.object
            ? missile.userData.object.position
            : ( missile.userData.destMesh ? missile.userData.destMesh.position : missile.position );

        l.scenograph.objects.projectiles.missile.active.splice( activeIndex, 1 );
        l.current_scene.scene.remove( missile );
        if ( missile.userData.trail ) {
            missile.userData.trail.destroyMesh();
            missile.userData.trail.deactivate();
        }
        l.scenograph.objects.projectiles.missile.loadExplosion(
            new THREE.Vector3( impact.x, impact.y, impact.z )
        );
    }

}
