/***
 * @name            SensorsContactSource
 * @description     Contact discovery for the sensors chart (scanner targets, structures and craft registries)
 * @namespace       l.scenograph.overlays.sensors.contactSource
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import l from '@/helpers/l.js';
import {
    STRUCTURE_CONTACT_CLASSES,
    getPlayerMesh,
} from '@/helpers/combat.js';

export default class SensorsContactSource {

    sensors;

    constructor( sensors ) {
        this.sensors = sensors;
    }

    getScannerTargets() {
        const playerMesh = getPlayerMesh();
        const scanners = playerMesh
            && playerMesh.userData
            && playerMesh.userData.actor
            && playerMesh.userData.actor.scanners;
        return scanners && scanners.targets ? scanners.targets : [];
    }

    isStructureMesh( mesh ) {
        if ( ! mesh || ! mesh.userData ) {
            return false;
        }
        return STRUCTURE_CONTACT_CLASSES.has( mesh.userData.objectClass );
    }

    /**
     * Scanner contacts plus scene structures / craft registries for a full chart.
     * The player is charted only as the centre marker — never as a second contact.
     */
    getSensorContacts() {
        const contacts = [];
        const seen = {};
        const targets = this.getScannerTargets();
        const playerMesh = getPlayerMesh();
        const playerUuid = playerMesh ? playerMesh.uuid : null;

        const addContact = ( mesh ) => {
            if ( ! mesh || seen[ mesh.uuid ] ) {
                return;
            }
            // Own ship already has the centre aircraft icon.
            if ( playerUuid && mesh.uuid === playerUuid ) {
                return;
            }
            seen[ mesh.uuid ] = true;
            contacts.push( mesh );
        };

        for ( let i = 0; i < targets.length; i++ ) {
            addContact( targets[ i ] && targets[ i ].mesh );
        }

        const scene = l.current_scene && l.current_scene.scene;
        if ( scene && scene.children ) {
            for ( let i = 0; i < scene.children.length; i++ ) {
                const child = scene.children[ i ];
                if ( this.isStructureMesh( child ) ) {
                    addContact( child );
                }
                // Targetable craft on the scene root (pirates, cargo, …).
                else if ( child.userData && child.userData.targetable ) {
                    addContact( child );
                }
            }
        }

        const addInstances = ( instances ) => {
            if ( ! instances ) {
                return;
            }
            for ( let i = 0; i < instances.length; i++ ) {
                addContact( instances[ i ] );
            }
        };

        const structures = l.scenograph.objects && l.scenograph.objects.structures;
        if ( structures ) {
            addInstances( structures.refinery && structures.refinery.instances );
            addInstances( structures.extractor && structures.extractor.instances );
        }

        const vehicles = l.scenograph.objects && l.scenograph.objects.vehicles;
        if ( vehicles ) {
            addInstances( vehicles.raven && vehicles.raven.instances );
            addInstances( vehicles.cargoShip && vehicles.cargoShip.instances );
        }

        return contacts;
    }

}
