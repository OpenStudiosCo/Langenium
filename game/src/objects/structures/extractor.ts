/**
 * Ocean extractor well.
 *
 * Flight collision uses mesh raycasts via StructureCollision — not AABBs.
 */

import ObjectBase from '../base';

class Extractor extends ObjectBase {

    public size: number = 150;

    constructor( config: any = {} ) {
        super();
        this.applyConfigPose( config );
        if ( typeof config.size === 'number' ) {
            this.size = config.size;
        }
        this.solid = true;
    }

}

export default Extractor;
