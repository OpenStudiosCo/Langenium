/**
 * Overworld city platform.
 *
 * Flight collision uses mesh raycasts via StructureCollision — not AABBs.
 * This object exists so World can load the YAML structure entry.
 */

import ObjectBase from '../base';

class Platform extends ObjectBase {

    constructor( config: any = {} ) {
        super();

        if ( config.position ) {
            this.position.x = config.position.x;
            this.position.y = config.position.y;
            this.position.z = config.position.z;
        }
        if ( config.rotation ) {
            this.rotation.x = config.rotation.x;
            this.rotation.y = config.rotation.y;
            this.rotation.z = config.rotation.z;
        }

        this.solid = true;
    }

}

export default Platform;
