/***
 * @name            sensors/constants
 * @description     Shared sensors overlay constants
 * @namespace       l.scenograph.overlays.sensors
 * @memberof        l.scenograph.overlays.sensors
 * @global
 */

import { COLOUR_DEFAULT } from '@/helpers/combat.js';

export const GRID_RADIUS = 48;
// Same scale for contact positions and structure ghosts (~48000 world units on the disc).
export const WORLD_SCALE = 0.001;
export const DISTANCE_NUB_METRES = 10000;
// Flight camera → sensors chart pull-out and crossfade on open.
export const OPEN_TRANSITION_MS = 600;
export const PLAYER_MARKER_ID = '__player__';
export const COLOUR_PLAYER = COLOUR_DEFAULT;
export const COLOUR_GRID = 0x5b6fd6;
export const COLOUR_SELECTED = 0xb8c4ff;
export const COLOUR_STRUCTURE = 0xffffff;
export const COLOUR_VIEW = 0xa8b8ff;
export const COLOUR_SCANNER_RANGE = 0x2f5bff;
export const SCANNER_RANGE_OPACITY = 0.4;
export const COLOUR_LON = 0xff3653;
export const COLOUR_LAT = 0x2c8fff;
export const VIEW_FRUSTUM_NEAR = 0.55;
export const VIEW_FRUSTUM_FAR = 7;
