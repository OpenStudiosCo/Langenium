/**
 * Game World class
 *
 * Loads and runs simulations of game scenes
 *
 */
// @todo: allow dynamic loading of other scenes.
import Overworld from "./scenes/overworld.yml";

import ActorPlayer from './actors/player2';

import ObjectHangar from './objects/structures/hangar';
import ObjectPlatform from './objects/structures/platform';
import ObjectRefinery from './objects/structures/refinery';
import ObjectExtractor from './objects/structures/extractor';
import ObjectPerson from './objects/person';

import CrystalField from './systems/crystalField';
import StructureCollision, { StructureRaycast } from './systems/structureCollision';
import {
    captureFlightSnapshot,
    copyFlightPose,
    reconcileFlightPose,
    restoreFlightSnapshot,
} from './systems/flightReconcile';

interface WorldConfig {
    actors: Record<string, any>;
    objects: Record<string, any>;
}

interface WorldInstance {
    actors: Record<string, any>;
    objects: Record<string, any>;
}

/**
 * Mesh-coupled aircraft advanced by World rather than the animation loop.
 * - control: client writes controls; World runs move + structure resolve
 * - steered: client/YUKA proposes nextPosition; World resolves and commits
 */
export type FlightCraftMode = 'control' | 'steered';

export type FlightCraftEntry = {
    craft: any;
    mode: FlightCraftMode;
    actor: any | null;
};

const PLAYER_NAME = 'Player';

export default class World {

    public config: WorldConfig;
    public instance: WorldInstance;

    /**
     * Overworld crystal field system — seeds, streams and harvests floating crystals.
     */
    public crystalField: CrystalField;

    /**
     * Outdoor flight collision — mesh raycasts registered by the client.
     */
    public structureCollision: StructureCollision;

    /**
     * Flight craft registered by the client (Valiant, Raven, …).
     */
    public flightCraft: Map<any, FlightCraftEntry>;

    private accumulator = 0;
    private running = false;

    constructor( sceneName: string ) {
        if ( sceneName === 'Overworld' ) {
            this.initialise( Overworld );
        }
    }

    /**
     * Initialise game world instance.
     *
     * Parses config and builds a self updating virtual world simulation.
     *
     * @todo:
     * - load abstract scene definition file overworld.yml and parse it
     * - loop over config to load game world simulation in here and scenograph in the client
     */
    initialise( config ) {
        this.config = {
            actors: config.actors,
            objects: config.objects
        }
        this.instance = {
            actors: new Map<string, any>(),
            objects: new Map<string, any>()
        };

        this.crystalField = new CrystalField();
        this.structureCollision = new StructureCollision();
        this.flightCraft = new Map();

        this.lastUpdateTime = performance.now();
        this.fixedDelta = 16; // ~60 FPS for logic


        this.load();
        this.start();

    }

    /**
     * Client registers Three.js mesh raycasting for outdoor structures.
     */
    setStructureRaycast( raycast: StructureRaycast | null ) {
        if ( this.structureCollision ) {
            this.structureCollision.setRaycast( raycast );
        }
    }

    /**
     * Register a mesh-coupled aircraft for World-owned flight ticks.
     */
    registerFlightCraft( craft: any, options: { mode?: FlightCraftMode; actor?: any } = {} ) {
        if ( ! craft || ! this.flightCraft ) {
            return;
        }
        this.flightCraft.set( craft, {
            craft,
            mode: options.mode === 'steered' ? 'steered' : 'control',
            actor: options.actor || null,
        } );
    }

    unregisterFlightCraft( craft: any ) {
        if ( ! craft || ! this.flightCraft ) {
            return;
        }
        this.flightCraft.delete( craft );
    }

    load() {
        // Load scene NPCs. The human player is spawned on Play from defaults / a save.
        for (const actorConfig of this.config.actors.values()) {
            if ( actorConfig.class === 'player' ) {
                continue;
            }

            const actorInstance: any = { config: actorConfig };
            // Set actor class first.
            actorInstance.actor = this.loadActor(actorConfig.class);

            // Set object class.
            actorInstance.object = this.loadObject(actorConfig);

            // Set objects actor properties to actor.
            if ( actorInstance.actor && actorInstance.object ) {
                actorInstance.object.actor = actorInstance.actor;
            }

            this.instance.actors.set(actorConfig.name, actorInstance);
        }

        // Load static objects into the world.
        for (const objectConfig of this.config.objects.values()) {
            const objectInstance: any = { config: objectConfig };

            // Set object class.
            objectInstance.object = this.loadObject(objectConfig);

            if (objectConfig.hangars){
                objectInstance.hangars = [];
                objectConfig.hangars.forEach(hangarConfig => {
                    // Merge hangar position with world position;
                    hangarConfig.position = {
                        x: hangarConfig.position.x + objectConfig.position.x,
                        y: hangarConfig.position.y, // skip this one as the y offset is model specific.
                        z: hangarConfig.position.z + objectConfig.position.z
                    };
                    const hangarInstance: any = { config: hangarConfig };
                    hangarInstance.object = this.loadObject({
                        ...hangarConfig,
                        model: 'hangar'
                    });
                    objectInstance.hangars.push(hangarInstance);
                });
            }

            this.instance.objects.set(objectConfig.name, objectInstance);
        }
    }

    loadActor(actorClass: string) {
        if (actorClass == 'player') {
            return new ActorPlayer();
        }
        else {
            return false;
        }
    }

    loadObject(config: any) {
        if (config.model == 'person') {
            return new ObjectPerson();
        }
        else if (config.model == 'hangar') {
            return new ObjectHangar(config);
        }
        else if (config.model == 'platform') {
            return new ObjectPlatform(config);
        }
        else if (config.model == 'refinery') {
            return new ObjectRefinery(config);
        }
        else if (config.model == 'extractor') {
            return new ObjectExtractor(config);
        }
        else {
            return false;
        }
    }

    /**
     * Insert the human player from defaults or a save overlay.
     * Replaces any previous player actor in this world instance.
     */
    spawnPlayer( playerConfig: any ) {
        this.despawnPlayer();

        const config = {
            ...playerConfig,
            name: playerConfig.name || PLAYER_NAME,
            class: 'player',
            model: 'person',
        };

        const actorInstance: any = { config };
        actorInstance.actor = this.loadActor( 'player' );
        actorInstance.object = this.loadObject( config );

        if ( actorInstance.actor && actorInstance.object ) {
            actorInstance.object.actor = actorInstance.actor;
        }

        if ( actorInstance.object && config.position ) {
            actorInstance.object.position.x = config.position.x;
            actorInstance.object.position.y = config.position.y;
            actorInstance.object.position.z = config.position.z;
        }
        if ( actorInstance.object && config.rotation ) {
            actorInstance.object.rotation.x = config.rotation.x;
            actorInstance.object.rotation.y = config.rotation.y;
            actorInstance.object.rotation.z = config.rotation.z;
        }

        this.instance.actors.set( config.name, actorInstance );
        return actorInstance;
    }

    despawnPlayer() {
        if ( ! this.instance || ! this.instance.actors ) {
            return;
        }

        for ( const [ name, actorInstance ] of this.instance.actors.entries() ) {
            if ( actorInstance && actorInstance.config && actorInstance.config.class === 'player' ) {
                this.instance.actors.delete( name );
            }
        }
    }

    getPlayer() {
        if ( ! this.instance || ! this.instance.actors ) {
            return null;
        }
        return this.instance.actors.get( PLAYER_NAME ) || null;
    }

    /**
     * Hangar config for a player's assignment (structure + hangarName).
     * Layout / pose data for the assigned bay — not inventory ownership.
     */
    getHangarConfig( hangarRef: { structure?: string; hangarName?: string } | null ) {
        if ( ! hangarRef || ! hangarRef.structure || ! hangarRef.hangarName ) {
            return null;
        }
        if ( ! this.instance || ! this.instance.objects ) {
            return null;
        }

        const structure = this.instance.objects.get( hangarRef.structure );
        if ( ! structure || ! structure.hangars ) {
            return null;
        }

        const hangarInstance = structure.hangars.find(
            ( entry: any ) => entry.config && entry.config.name === hangarRef.hangarName
        );
        return hangarInstance && hangarInstance.config ? hangarInstance.config : null;
    }

    start() {
        this.running = true;
        this.lastUpdateTime = performance.now();

        const loop = () => {
            if (!this.running) return;

            const now = performance.now();
            const frameTime = now - this.lastUpdateTime;
            this.lastUpdateTime = now;

            // Prevent spiral of death
            this.accumulator += Math.min(frameTime, 250);

            while (this.accumulator >= this.fixedDelta) {
                this.update();
                this.accumulator -= this.fixedDelta;
            }

            setTimeout(loop, 0);
        };

        loop();
    }

    stop() {
        this.running = false;
    }

    update() {
        for (const actorInstance of this.instance.actors.values()) {
            if (actorInstance.actor) {
                actorInstance.actor.update(this.fixedDelta);
            }
            if (actorInstance.object) {
                actorInstance.object.update(this.fixedDelta);
                const controls = actorInstance.actor.controls;
                if (
                    controls.forward
                    || controls.back
                    || controls.strafeLeft
                    || controls.strafeRight
                ) {
                    this.checkHangarCollisions(actorInstance);
                }
            }
        }

        // Flight craft are stepped from the client frame loop via stepFlightCraft()
        // so movement stays vsync-aligned; this setTimeout loop owns person/hangar only.
    }

    /**
     * Advance registered aircraft: shared systems, movement, structure resolve.
     * Called once per rendered frame with the frame delta (seconds) so pose
     * commits stay in lockstep with mesh presentation.
     *
     * @param deltaSeconds Seconds since the previous frame (YUKA / rAF delta).
     */
    stepFlightCraft( deltaSeconds: number = 1 / 60 ) {
        if ( ! this.flightCraft || this.flightCraft.size === 0 ) {
            return;
        }

        let dt = deltaSeconds;
        if ( ! dt || dt <= 0 ) {
            dt = 1 / 60;
        }
        // Cap so a hitch does not teleport the craft.
        if ( dt > 0.05 ) {
            dt = 0.05;
        }

        // aircraft.move treats values > 1 as milliseconds.
        const moveDelta = dt * 1000;

        for ( const entry of this.flightCraft.values() ) {
            const craft = entry.craft;
            if ( ! craft || craft.respawning ) {
                continue;
            }

            // Client gates flight when paused / not piloting (worldFlightActive === false).
            if ( craft.worldFlightActive === false ) {
                continue;
            }

            // Shared sim systems (scanners, weapons, countermeasures, AI defence).
            if ( entry.actor && typeof entry.actor.animate === 'function' ) {
                entry.actor.animate( dt );
            }

            if ( entry.mode === 'control' ) {
                this.stepControlFlight( craft, moveDelta, dt );
            }
            else {
                // Steered craft: nextPosition proposed by client/YUKA; World commits.
                this.checkStructureCollisions( craft );
                if ( typeof craft.reconcileSteeringPose === 'function' ) {
                    craft.reconcileSteeringPose();
                }
            }
        }
    }

    /**
     * Dual integrate: client-style prediction (no solids) + World authority
     * (move + structure resolve). Soft-correct presentation toward authority.
     */
    stepControlFlight( craft: any, moveDelta: number, deltaSeconds: number ) {
        if ( typeof craft.move !== 'function' ) {
            return;
        }

        const snap = captureFlightSnapshot( craft );

        // Prediction — same move, no structure resolve (responsive local feel).
        restoreFlightSnapshot( craft, snap );
        craft.move( moveDelta );
        if ( typeof craft.commitNextPosition === 'function' ) {
            craft.commitNextPosition();
        }
        const predicted = copyFlightPose( craft );

        // Authority — re-integrate from the same snapshot with solids.
        restoreFlightSnapshot( craft, snap );
        craft.move( moveDelta );
        this.checkStructureCollisions( craft );

        const authority = copyFlightPose( craft );
        const present = reconcileFlightPose( predicted, authority, deltaSeconds );
        craft.presentPosition = present.position;
        craft.presentRotation = present.rotation;
    }

    checkHangarCollisions(actorInstance: any) {
        // Get object's proposed AABB at next position
        const actorAABB = actorInstance.object.getAABBNext();

        // Ensure the user is still inside the hangar area and clear of obstacles.
        let inside = false;
        let blocked = false;
        if (actorInstance.config.hangar) {
            this.instance.objects.forEach((objectInstance, objectName) => {
                if (objectName == actorInstance.config.hangar.structure) {
                    if (objectInstance.hangars) {
                        objectInstance.hangars.forEach((hangarInstance) => {
                            if (hangarInstance.config.name == actorInstance.config.hangar.hangarName) {

                                for (const componentAABB of hangarInstance.object.aabb ) {
                                    if (this.aabbContained(actorAABB, componentAABB)) {
                                        inside = true;
                                        break;
                                    }
                                }

                                const obstacles = hangarInstance.object.obstacles || [];
                                for (const obstacleAABB of obstacles) {
                                    // Walking is horizontal; XZ overlap is enough to block.
                                    if (this.aabbOverlapsXZ(actorAABB, obstacleAABB)) {
                                        blocked = true;
                                        break;
                                    }
                                }

                            }
                        });
                    }

                }
            });

        }
        if (inside && ! blocked) {
            actorInstance.object.commitNextPosition();
        }

    }

    /**
     * Aircraft flight: propose via nextPosition; StructureCollision raycasts
     * outdoor meshes and commits only when the segment is clear.
     */
    checkStructureCollisions( mover: any ) {
        if ( ! mover || ! this.structureCollision ) {
            if ( mover && typeof mover.commitNextPosition === 'function' ) {
                mover.commitNextPosition();
            }
            return true;
        }

        // No probe yet (client still loading) — allow movement rather than freeze.
        if ( ! this.structureCollision.hasRaycast() ) {
            if ( typeof mover.commitNextPosition === 'function' ) {
                mover.commitNextPosition();
            }
            return true;
        }

        return this.structureCollision.resolveMove( mover );
    }

    /**
     * NPC segment test against the same outdoor mesh raycast probe.
     */
    segmentHitsStructure( from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number } ) {
        if ( ! this.structureCollision || ! this.structureCollision.hasRaycast() ) {
            return false;
        }
        return this.structureCollision.segmentBlocked( from, to );
    }

    // Checks if actor Bounding Box is within the component Bounding Box.
    // Small slack only: the player spawns on the bay Z edge (halfSize sticks
    // out past the authored AABB), so zero offset freezes movement. Keep this
    // well under the old 1.25 so the hangar camera near plane (0.2) does not
    // slice wall meshes.
    aabbContained(actorBounds, componentBounds) {
        const offset = 0.4;
        return (
            actorBounds.min.x >= componentBounds.min.x - offset &&
            actorBounds.max.x <= componentBounds.max.x + offset &&
            actorBounds.min.y >= componentBounds.min.y - offset &&
            actorBounds.max.y <= componentBounds.max.y + offset &&
            actorBounds.min.z >= componentBounds.min.z - offset &&
            actorBounds.max.z <= componentBounds.max.z + offset
        );
    }

    // Horizontal overlap for solid hangar obstacles (ignore Y so pedestal
    // origins that sit below eye height still block walking).
    aabbOverlapsXZ(a, b) {
        return (
            a.min.x <= b.max.x &&
            a.max.x >= b.min.x &&
            a.min.z <= b.max.z &&
            a.max.z >= b.min.z
        );
    }

}
