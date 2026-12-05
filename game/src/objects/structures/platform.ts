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
        this.applyConfigPose( config );
        this.solid = true;
    }

}

export default Platform;
