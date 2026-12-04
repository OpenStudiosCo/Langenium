/***
 * Scenograph class
 * 
 * Controls which scene composition is being played in the game client
 * 
 * e.g. entities, scenery objects, sky box, lighting, effects.
 */

/**
 * Vendor libs
 */
import * as THREE from "three";
import * as YUKA from 'yuka';
import { getGPUTier } from "detect-gpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Internal libs and helpers.
 */
import l from "@/helpers/l.js";
import { calculateAdjustedGapSize } from '@/helpers/math.js';

import Actors from "@/scenograph/actors.js";
import Cameras from "@/scenograph/cameras.js";
import Controls from "@/scenograph/controls.js";
import Director from "@/scenograph/director.js";
import Effects from "@/scenograph/effects";
import Events from "./scenograph/events";
import Materials from "@/scenograph/materials.js";
import Objects from "@/scenograph/objects";
import Overlays from "@/scenograph/overlays.js";


import Debugging from '@/scenograph/modes/debugging.js';
import Fast from '@/scenograph/modes/fast.js';
import Multiplayer from "@/scenograph/modes/multiplayer.js";

/**
 * Scene controllers
 */
import { updateTriggers } from "@/scenograph/triggers";
import {
  updateTweens,
} from "@/scenograph/tweens";

export default class Scenograph {

    actors;

    cameras;

    /**
     * @instance Controls;
     */
    controls;

    effects;

    materials;

    modes;

    objects;

    overlays;

    sceneManager;

    /**
     * @instance YUKA.EntityManager;
     */
    entityManager;
    
    /**
     * @instance YUKA.Time;
     */
    time;

    // Pixel dimensions of the main renderer.
    height;
    width;

    constructor() {

        this.modes = {};

        /**
         * Cameras.
         */
        this.actors = new Actors();

        /**
         * Cameras.
         */
        this.cameras = new Cameras();

        /**
         * Controls.
         */
        this.controls = new Controls();

        /**
         * Effects.
         */
        this.effects = new Effects();

        /**
         * Events
         */
        this.events = new Events();

        /**
         * Custom materials.
         */
        this.materials = new Materials();

        /**
         * Objects.
         */
        this.objects = new Objects();

        /**
         * Overlays.
         */
        this.overlays = new Overlays();

        /**
         * Scene Manager.
         */
        this.director = new Director();

        /**
         * Setup the different game modes (controllers)
         */

        /**
         * Debugging.
         */
        this.modes.debugging = new Debugging();

        /**
         * Fast mode.
         */
        this.modes.fast = new Fast();

        /**
         * Multiplayer allows connecting to server.
         */
        this.modes.multiplayer = new Multiplayer();

        /**
         * YUKA modules
         */
        this.entityManager = new YUKA.EntityManager();
        this.time = new YUKA.Time();

        // Last accepted NPC poses for World structure collision.
        this._npcLastPos = {};

    }

    /**
     * After YUKA moves NPC craft, reject poses that hit outdoor structure meshes.
     * Hit tests go through World.structureCollision (same raycast probe as the player).
     */
    preventNpcStructureClip() {
        const world = l.current_scene && l.current_scene.world;
        if ( ! world || typeof world.segmentHitsStructure !== 'function' ) {
            return;
        }

        const ravens = this.objects
            && this.objects.vehicles
            && this.objects.vehicles.raven
            && this.objects.vehicles.raven.instances;
        if ( ! ravens ) {
            return;
        }

        for ( let i = 0; i < ravens.length; i++ ) {
            const mesh = ravens[ i ];
            if ( ! mesh || ! mesh.uuid ) {
                continue;
            }

            const pos = mesh.position;
            const last = this._npcLastPos[ mesh.uuid ];
            if ( ! last ) {
                this._npcLastPos[ mesh.uuid ] = { x: pos.x, y: pos.y, z: pos.z };
                continue;
            }

            if ( world.segmentHitsStructure( last, pos ) ) {
                pos.x = last.x;
                pos.y = last.y;
                pos.z = last.z;
                const actor = mesh.userData && mesh.userData.actor;
                const entity = actor && actor.entity;
                if ( entity ) {
                    entity.position.set( pos.x, pos.y, pos.z );
                    if ( entity.velocity ) {
                        entity.velocity.set( 0, 0, 0 );
                    }
                }
                mesh.updateMatrix();
                continue;
            }

            this._npcLastPos[ mesh.uuid ] = { x: pos.x, y: pos.y, z: pos.z };
        }
    }


    /**
     * Game 3D initialiser, called by l when it's finished loading.
     */
    async init() {

        // Check the GPU capability.
        await this.checkGPUTier();

        // Setup asset loaders.
        this.setupLoaders();

        // Size
        l.current_scene.settings.adjusted_gap = calculateAdjustedGapSize();
        l.current_scene.room_depth = 8 * l.current_scene.settings.adjusted_gap;

        l.scenograph.setViewportSize();

        // Setup renderers.
        l.scenograph.setupRenderers();

        // Setup the cameras.
        this.cameras.init();

        // Reusable pointer for tracking user interaction.
        l.current_scene.pointer = new THREE.Vector3();

        // Reusable raycaster for tracking what the user tried to hit.
        l.current_scene.raycaster = new THREE.Raycaster();

        // Load all object classes.
        await this.objects.init();

        // Scene Setup.
        l.current_scene.setup();

        // Bloom effect materials.
        l.current_scene.materials = {};

        // Activate controls
        this.controls.init();

        // Activate Event listeners.
        this.events.init();

    };

    async checkGPUTier() {
        // Check the GPU tier to allow advanced effects if 3 or greater.
        const gpuTier = await getGPUTier();
        l.config.client_info.gpu = gpuTier;

        if ( !l.config.settings.fast ) {
            if (
                l.config.client_info.gpu &&
                l.config.client_info.gpu.tier &&
                l.config.client_info.gpu.tier >= 3
            ) {
                // Enable effects
                l.config.settings.fast = false;
            }
        }
    }

    /**
     * Animate hook runner.
     * 
     * This is the primary animate function that drives the entire game client
     * and runs anonymously so must only reference global objects or properties.
     * 
     * @method animate
     * @memberof Scenograph
     * @global
     * @note All references within this method should be globally accessible.
    **/
    animate( currentTime ) {
        updateFPS();

        const delta = l.scenograph.time.update().getDelta();

        if ( l.current_scene.started ) {

            if ( l.current_scene.animation_queue.length > 0 ) {
                for (
                    var i = 0;
                    i < l.current_scene.animation_queue.length;
                    i++
                ) {
                    l.current_scene.animation_queue[ i ]( delta );
                }
            }

            l.scenograph.entityManager.update( delta );

            // NPC aircraft are moved by YUKA after the animation queue; resolve
            // against World structure solids (same volumes as the player).
            l.scenograph.preventNpcStructureClip();

            updateTriggers( currentTime );

            updateTweens( currentTime );

            if ( l.current_scene.objects.logo && l.current_scene.objects.logo.mesh.visible ) {
                l.current_scene.objects.logo.place();
            }
        }


        // Render the composer
        if (
            // Effects loaded.
            ( l.current_scene.effects.postprocessing.passes && l.current_scene.effects.postprocessing.passes.length > 0 ) &&
            // Not fast mode.
            ( !l.config.settings.fast )
        ) {
            l.current_scene.effects.postprocessing.render();
        } else {
            l.current_scene.renderers.webgl.render( l.current_scene.scene, l.scenograph.cameras.active ); // Render the scene without the effects
        }

        if ( l.current_scene.objects.logo ) {
            l.current_scene.objects.logo.render();
        }

        requestAnimationFrame( l.scenograph.animate );
    }

    setupLoaders() {
        l.current_scene.loaders.gtlf = new GLTFLoader();
        l.current_scene.loaders.object = new THREE.ObjectLoader();
        l.current_scene.loaders.texture = new THREE.TextureLoader();
    }


    /**
     * Setup 3D webgl renderer and configure it.
     */
    setupRenderers() {
        // Main 3D webGL Renderer.
        l.current_scene.renderers.webgl = new THREE.WebGLRenderer( {
            powerPreference: "high-performance",
            antialias: false,
            stencil: false,

            // disabled to prevent transparency issues on fast mode
            // depth: false
        } );
        l.current_scene.renderers.webgl.setPixelRatio( window.devicePixelRatio );
        l.current_scene.renderers.webgl.setSize(
            l.scenograph.width,
            l.scenograph.height,
        );
        document
            .querySelector( "#webgl" )
            .appendChild( l.current_scene.renderers.webgl.domElement );
    }

    setViewportSize() {
        l.scenograph.width = document.documentElement.clientWidth || window.innerWidth;
        l.scenograph.height = document.documentElement.clientHeight  || window.innerHeight;
    }


}

/**
 * @todo: move to helpers file or into class above
 */
function updateFPS() {
    // Calculate FPS
    l.current_scene.stats.currentTime = performance.now();
    const timeDiff =
        l.current_scene.stats.currentTime -
        l.current_scene.stats.lastTime;
    l.current_scene.stats.frameCount++;
    if ( timeDiff >= 1000 ) {
        l.current_scene.stats.fps = Math.round(
            ( l.current_scene.stats.frameCount * 1000 ) / timeDiff
        );
        l.current_scene.stats.frameCount = 0;
        l.current_scene.stats.lastTime =
            l.current_scene.stats.currentTime;
    }
}
