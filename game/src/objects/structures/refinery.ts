/**
 * Ocean refinery.
 *
 * Flight collision uses mesh raycasts via StructureCollision — not AABBs.
 */

import ObjectBase from '../base';

class Refinery extends ObjectBase {

    public size: number = 1000;

    constructor( config: any = {} ) {
        super();
        this.applyConfigPose( config );
        if ( typeof config.size === 'number' ) {
            this.size = config.size;
        }
        this.solid = true;
    }

}

export default Refinery;
