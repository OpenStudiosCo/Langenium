/**
 * Director.
 *
 * Scene Management class.
 * 
 * Produces a scene graph based on the game world simulation and maps it to client functions.
 */

/**
 * Vendor libs and base class.
 */
import * as THREE from "three";

/**
 * Internal libs and helpers
 */
import l from '@/helpers/l.js';

/**
 * World Simulation
 */
import World from '#/game/src/world';
import { bindWorldStructureRaycast } from '@/scenograph/structure_collision.js';

/**
 * Scene controllers
 */
import { setupTriggers, updateTriggers } from "@/scenograph/triggers";
import {
  setupTweens,
  updateTweens,
  startTweening,
} from "@/scenograph/tweens";



export default class Director {
    constructor() {

      /**
       * Animation queue.
       */
      this.animation_queue = [];

      /**
       * Primary scene camera
       *
       * @memberof THREE.Camera
       */
      this.camera = false;

      /**
       * Effects composers and their layers.
       *
       * @memberof Object { postprocessing.EffectComposer }
       */
      this.effects = {
        particles: false,
        postprocessing: false
      };

      /**
       * Fast mode (bloom off, no shadows)
       *
       * @memberof Boolean
       */
      this.fast = true;


      /**
       * Game world simulation.
       */
      this.world = false;

      /**
       * Reusable loaders for assets.
       */
      this.loaders = {
        gltf: false,
        object: false,
        texture: false,
        stats: {
          fonts: {
            target: 0, // @todo: Check if this affects double loads, shouldn't with caching.
            loaded: 0
          },
          gtlf: {
            target: 0, // @todo: Check if this affects double loads, shouldn't with caching.
            loaded: 0
          },
          screens: {
            target: 0,
            loaded: 0
          },
          svg: {
            target: 1,
            loaded: 0
          },
          textures: {
            target: 9,
            loaded: 0
          }
        },

        /**
         * UI controller
         */
        ui: false
      };

      /**
       * Reusable materials for assets
       */
      this.materials = false;

      /**
       * Camera is being moved by tweening.
       *
       * @memberof Boolean
       */
      this.moving = false;

      /**
       * Current position of the users pointer.
       *
       * @memberof THREE.Vector2
       */
      this.pointer = false;

      /**
       * Raycaster that projects into the scene from the users pointer and picks up collisions for interaction.
       *
       * @memberof THREE.Raycaster
       */
      this.raycaster = false;

      /**
       * Ready to begin.
       */

      this.ready = false;

      /**
       * Renderers that create the scene.
       *
       * @memberof Object { THREE.Renderer , ... }
       */
      this.renderers = {
        webgl: false
      };

      /**
       * Settings that controls the scene.
       *
       * @memberof Object
       */
      this.settings = {
        adjusted_gap: false, // calculated value
        game_controls: false, // show in-game control overlays.
        gap: 1.3, // depth(z axis) gap between desks
        light: {
          fast: {
            desk: {
              normal: 0.015, active: 0.05
            },
            neonSign: {
              normal: 0.35, active: 0.05
            }
          },
          highP: {
            desk: {
              normal: 0.015, active: 0.035
            },
            neonSign: {
              normal: 0.1, active: 0.05
            }
          }

        },
        room_depth: false, // calculated value
        scale: 11, // do not change, braeks css screen sizes
        startPosZ: - 10 // updated responsive eugene levy
      };


      /**
       * Currently selected object.
       *
       * @memberof THREE.Object3d
       */
      this.selected = false;

      /**
       * Skip the intro sequence for this scene.
       */
      this.skipintro = false;

      /**
       * If the main sequence has begun.
       *
       * @memberof Boolean
       */
      this.started = false;

      /**
       * Custom array of game performance stats.
       */
      this.stats = {
          /**
         * Frames Per Second (FPS)
         *
         * @memberof Integer
         */
        currentTime: performance.now(),
        fps: 0,
        frameCount: 0,
        lastTime: performance.now(),
      };

      /**
       * All scene triggers.
       *
       * @memberof Object
       */
      this.triggers = {};

      /**
       * All scene tweens.
       *
       * @memberof Object
       */
      this.tweens = {};
    }

    // Load world instance from game classes.
    load( sceneName ) {
      this.world = new World( sceneName );

      return this;
    }

    // Load the objects in world instance to the current scene.
    async setup() {
      this.setupSceneDefaults();

      this.loadInstance();

      this.finishSetup();
    }

    async loadInstance() {

        await this.world.config.objects.forEach( async object_config => {
            if ( object_config.model == 'extractor' ) {
                l.scenograph.director.loadObject(
                object_config,
                await l.scenograph.objects.structures.extractor.get()
                );
            }
            if ( object_config.model == 'platform' ) {
                l.scenograph.director.loadObject(
                object_config,
                await l.scenograph.objects.structures.platform.get()
                );
            }
            if ( object_config.model == 'refinery' ) {
                l.scenograph.director.loadObject(
                object_config,
                await l.scenograph.objects.structures.refinery.get()
                );
            }
        } );

        this.world.config.actors.forEach( async object_config => {
            if ( object_config.class == 'cargoShip' ) {
                l.scenograph.director.loadObject(
                object_config,
                await l.scenograph.objects.vehicles.cargoShip.get()
                );
            }
            if ( object_config.class == 'pirate' ) {
                l.scenograph.director.loadObject(
                object_config,
                await l.scenograph.objects.vehicles.raven.get()
                );
            }

        } );

        // Human player is spawned from defaults / a save slot when Play starts.

    }

    /**
     * Spawn the World player and bind the scenograph Player.
     */
    async spawnPlayer( playerConfig ) {
        const actorInstance = this.world.spawnPlayer( playerConfig );
        const player = await l.scenograph.actors.ensurePlayer( actorInstance );
        l.scenograph.actors.player = player;
        return player;
    }

    despawnPlayer() {
        if ( this.world ) {
            this.world.despawnPlayer();
        }
    }

    async loadObject( config, object ) {
      object.position.x = config.position.x;
      object.position.y = config.position.y;
      object.position.z = config.position.z;

      if ( config.rotation ) {
        object.rotation.x = config.rotation.x;
        object.rotation.y = config.rotation.y;
        object.rotation.z = config.rotation.z;
      }

      // Aircraft (and similar) respawn from startPosition — keep it aligned with scene config.
      if ( object.userData.object && object.userData.object.startPosition && config.position ) {
        object.userData.object.startPosition.x = config.position.x;
        object.userData.object.startPosition.y = config.position.y;
        object.userData.object.startPosition.z = config.position.z;
      }

      // Keep the game aircraft pose aligned with the placed mesh before World ticks.
      if ( object.userData.object && object.userData.object.position ) {
        object.userData.object.position.x = object.position.x;
        object.userData.object.position.y = object.position.y;
        object.userData.object.position.z = object.position.z;
        object.userData.object.nextPosition.x = object.position.x;
        object.userData.object.nextPosition.y = object.position.y;
        object.userData.object.nextPosition.z = object.position.z;
        if ( object.userData.object.rotation && object.rotation ) {
          object.userData.object.rotation.x = object.rotation.x;
          object.userData.object.rotation.y = object.rotation.y;
          object.userData.object.rotation.z = object.rotation.z;
        }
      }

      // Pirate (and similar) AI patrols are built at construction time, before
      // this pose is applied — re-anchor them now that the mesh is placed.
      if (
        object.userData.actor
        && typeof object.userData.actor.repositionPatrol === 'function'
      ) {
        object.userData.actor.repositionPatrol();
      }

      // Steered NPC aircraft: YUKA proposes, Flight resolves structure collisions.
      if (
        object.userData.object
        && object.userData.actor
        && this.world
        && this.world.flight
        && typeof this.world.flight.register === 'function'
        && object.userData.objectClass === 'bot'
      ) {
        this.registerSteeredFlightCraft( object );
      }

      object.name = config.name;
      object.userData.config = config;

      // @todo: add to current_scene array relevant to object class.

      l.current_scene.scene.add(
        object
      );
    }

    /**
     * Register a YUKA-steered aircraft so Flight owns structure resolve.
     */
    registerSteeredFlightCraft( mesh ) {
      const craft = mesh.userData.object;
      const actor = mesh.userData.actor;
      const flight = this.world && this.world.flight;
      if ( ! craft || ! flight ) {
        return;
      }

      craft.worldFlightActive = false;
      craft.reconcileSteeringPose = () => {
        const entity = actor && actor.entity;
        if ( ! entity || ! entity.position ) {
          return;
        }
        const dx = entity.position.x - craft.position.x;
        const dy = entity.position.y - craft.position.y;
        const dz = entity.position.z - craft.position.z;
        const drifted = ( dx * dx + dy * dy + dz * dz ) > 0.0001;
        entity.position.set( craft.position.x, craft.position.y, craft.position.z );
        if ( drifted && entity.velocity ) {
          entity.velocity.set( 0, 0, 0 );
        }
        mesh.position.set( craft.position.x, craft.position.y, craft.position.z );
        if ( typeof mesh.updateMatrix === 'function' ) {
          mesh.updateMatrix();
        }
      };

      flight.register( craft, { mode: 'steered', actor } );
    }

    async setupSceneDefaults() {

      /**
       * Tracked meshes and mesh groups that compose the scene.
       *
       * @memberof Object
       */
      l.current_scene.objects = {};

      /**
       * The main scene container.
       *
       * @memberof THREE.Scene
       */
      l.current_scene.scene = new THREE.Scene();
      l.current_scene.scene.visible = false;

      l.scenograph.effects.init();

      const demoTour = l.scenograph.actors.get( 'Demo Tour' );
      await demoTour.load();
      l.current_scene.objects.demoTour = demoTour;
      l.current_scene.scene.add(
        demoTour.mesh
      );
      l.current_scene.animation_queue.push(
        delta => demoTour.animate( delta )
      );


      l.current_scene.objects.door = await l.scenograph.objects.preloader.createDoor();
      l.current_scene.objects.door.position.set(
        -l.scenograph.objects.preloader.doorWidth / 2,
        -5 + l.scenograph.objects.preloader.doorHeight / 2,
        -15 + l.current_scene.room_depth / 2
      );
      l.current_scene.scene.add( l.current_scene.objects.door );

      // Setup skybox
      l.current_scene.objects.sky = new l.scenograph.objects.environment.sky();
      l.current_scene.scene.add(
        l.current_scene.objects.sky.mesh
      );
      l.current_scene.animation_queue.push(
        l.current_scene.objects.sky.animate
      );

      // Setup ocean
      //l.current_scene.objects.ocean = new Ocean( extractors.extractorLocations );
      l.current_scene.objects.ocean = new l.scenograph.objects.environment.ocean(
        l.scenograph.objects.structures.extractor.extractorLocations
       );
      l.current_scene.scene.add(
        l.current_scene.objects.ocean.water
      );
      l.current_scene.animation_queue.push(
        l.current_scene.objects.ocean.animate
      );

      // Crystal field — positions come from the world sim.
      l.current_scene.objects.crystalField = new l.scenograph.objects.environment.crystalField();
      l.current_scene.scene.add(
        l.current_scene.objects.crystalField.instance
      );
      l.current_scene.animation_queue.push(
        l.current_scene.objects.crystalField.animate
      );

      l.current_scene.objects.logo = new l.scenograph.objects.logo();
      await l.current_scene.objects.logo.load();
      l.current_scene.animation_queue.push(
        l.current_scene.objects.logo.animate
      );

      // Adjust ambient light intensity
      l.current_scene.objects.ambientLight = new THREE.AmbientLight(
        l.config.settings.fast ? 0x555555 : 0x444444
      ); // Dim ambient light color
      l.current_scene.objects.ambientLight.name = 'Main Light';
      l.current_scene.objects.ambientLight.intensity = Math.PI;
      l.current_scene.scene.add(
        l.current_scene.objects.ambientLight
      );

      l.current_scene.objects.screens_loaded = 0;
      l.current_scene.objects.room = await l.scenograph.objects.preloader.createOfficeRoom();
      l.current_scene.scene.add( l.current_scene.objects.room );


      // Setup triggers
      setupTriggers();

      // Setup Tweens.
      setupTweens();


    }

    finishSetup() {
      // Add objects to animation queue.
      l.current_scene.animation_queue.push(
        l.scenograph.objects.animate
      );
      // Check if we've finished loading.
      let bootWaiter = setInterval( () => {
        if (
          // Check door sign is loaded up.
          l.current_scene.objects.door_sign
        ) {
          l.current_scene.ready = true;
          clearTimeout( bootWaiter );

          // Bind outdoor flight raycasts once structure meshes are present.
          bindWorldStructureRaycast( this.world );

          // Start tweens.
          startTweening();

          requestAnimationFrame( l.scenograph.animate );
        }
      }, 100 );
    }


}
