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
import Game from "@/scenograph/game.js";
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

    /**
     * Bridge between scenograph and shared game simulation.
     * @instance Game
     */
    game;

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
         * Simulation bridge — wires live client I/O into shared game actors.
         */
        this.game = new Game();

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

            // YUKA proposes NPC poses into aircraft.nextPosition.
            l.scenograph.entityManager.update( delta );

            // Flight owns move + structure resolve; step once per frame
            // so commits stay vsync-aligned with mesh presentation.
            const world = l.current_scene.world;
            const flight = world && world.flight;
            if ( flight && typeof flight.step === 'function' ) {
                flight.step( delta );
            }

            const player = l.scenograph.actors && l.scenograph.actors.player;
            if ( player && typeof player.presentFlight === 'function' ) {
                player.presentFlight( delta );
            }

            // Missiles simulate on World; client only presents meshes / VFX.
            const missiles = world && world.missiles;
            if ( missiles && typeof missiles.step === 'function' ) {
                const now = l.current_scene.stats
                    ? l.current_scene.stats.currentTime
                    : performance.now();
                missiles.step( delta, now );
            }
            const missilePresent = l.scenograph.objects
                && l.scenograph.objects.projectiles
                && l.scenograph.objects.projectiles.missile;
            if ( missilePresent && typeof missilePresent.present === 'function' ) {
                missilePresent.present( delta );
            }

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
