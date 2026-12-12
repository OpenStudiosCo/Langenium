/***
 * @name            StructureCollisionProbe
 * @description     Three.js mesh raycast probe for outdoor World flight collision
 * @namespace       l.scenograph
 * @memberof        l.scenograph
 */

/**
 * Internal libs and helpers.
 */
import l from '@/helpers/l.js';

/**
 * Vendor libs.
 */
import * as THREE from 'three';

// Outdoor solids for flight raycasts (hangar stays on World AABB walking).
// Sensors contact set also includes hangar — keep those lists aligned when adding types.
const SOLID_OBJECT_CLASSES = new Set( [
    'city',
    'refinery',
    'extractors',
    'structure',
] );

const MESH_CACHE_MS = 1000;

let cachedMeshes = null;
let cachedAt = 0;

/**
 * Collect outdoor structure roots the flight probe may hit.
 * Hangar interiors stay on World AABB walking collision.
 */
export function collectSolidStructureMeshes( forceRefresh = false ) {
    const now = performance.now();
    if (
        ! forceRefresh
        && cachedMeshes
        && ( now - cachedAt ) < MESH_CACHE_MS
    ) {
        return cachedMeshes;
    }

    const meshes = [];
    const seen = new Set();

    const add = ( mesh ) => {
        if ( ! mesh || seen.has( mesh.uuid ) ) {
            return;
        }
        seen.add( mesh.uuid );
        meshes.push( mesh );
    };

    const structures = l.scenograph.objects && l.scenograph.objects.structures;
    if ( structures ) {
        if ( structures.platform && structures.platform.instances ) {
            structures.platform.instances.forEach( add );
        }
        if ( structures.refinery && structures.refinery.instances ) {
            structures.refinery.instances.forEach( add );
        }
        if ( structures.extractor && structures.extractor.instances ) {
            structures.extractor.instances.forEach( add );
        }
    }

    const scene = l.current_scene && l.current_scene.scene;
    if ( scene && scene.children ) {
        for ( let i = 0; i < scene.children.length; i++ ) {
            const child = scene.children[ i ];
            if (
                child
                && child.userData
                && SOLID_OBJECT_CLASSES.has( child.userData.objectClass )
            ) {
                add( child );
            }
        }
    }

    cachedMeshes = meshes;
    cachedAt = now;
    return meshes;
}

/**
 * Wire Flight.collisions structure raycast to Three.js mesh tests.
 */
export function bindWorldStructureRaycast( world ) {
    const flight = world && world.flight;
    if ( ! flight || typeof flight.setStructureRaycast !== 'function' ) {
        return;
    }

    // Refresh once at bind so newly loaded instances are included.
    collectSolidStructureMeshes( true );

    const raycaster = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();

    flight.setStructureRaycast( ( from, dir, maxDistance ) => {
        const solids = collectSolidStructureMeshes();
        if ( ! solids.length ) {
            return null;
        }

        origin.set( from.x, from.y, from.z );
        direction.set( dir.x, dir.y, dir.z ).normalize();
        raycaster.set( origin, direction );
        raycaster.far = Math.max( 0.01, maxDistance );
        raycaster.near = 0;

        const hits = raycaster.intersectObjects( solids, true );
        if ( ! hits.length ) {
            return null;
        }

        return { distance: hits[ 0 ].distance };
    } );
}
