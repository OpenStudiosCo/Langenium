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
        if ( typeof config.size === 'number' ) {
            this.size = config.size;
        }

        this.solid = true;
    }

}

export default Extractor;
