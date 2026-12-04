/**
 * Minimal vector helpers for combat simulation (no rendering dependency).
 */

export type Vec3 = { x: number; y: number; z: number };

export function vec3( x = 0, y = 0, z = 0 ): Vec3 {
    return { x, y, z };
}

export function copyVec( out: Vec3, source: Vec3 ): Vec3 {
    out.x = source.x;
    out.y = source.y;
    out.z = source.z;
    return out;
}

/** Allocate a new vector with the same components as `source`. */
export function cloneVec( source: Vec3 ): Vec3 {
    return { x: source.x, y: source.y, z: source.z };
}

export function addScaled( out: Vec3, base: Vec3, direction: Vec3, scale: number ): Vec3 {
    out.x = base.x + direction.x * scale;
    out.y = base.y + direction.y * scale;
    out.z = base.z + direction.z * scale;
    return out;
}

export function lengthSq( v: Vec3 ): number {
    return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function length( v: Vec3 ): number {
    return Math.sqrt( lengthSq( v ) );
}

export function normalize( v: Vec3 ): Vec3 {
    const len = length( v );
    if ( len < 1e-8 ) {
        return vec3( 0, 0, -1 );
    }
    return vec3( v.x / len, v.y / len, v.z / len );
}

export function sub( a: Vec3, b: Vec3 ): Vec3 {
    return vec3( a.x - b.x, a.y - b.y, a.z - b.z );
}

export function distance( a: Vec3, b: Vec3 ): number {
    return length( sub( a, b ) );
}

export function dot( a: Vec3, b: Vec3 ): number {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross( a: Vec3, b: Vec3 ): Vec3 {
    return vec3(
        a.y * b.z - a.z * b.y,
        a.z * b.x - a.x * b.z,
        a.x * b.y - a.y * b.x
    );
}

/**
 * Rotate unit vector `current` toward unit vector `desired` by at most `maxRadians`.
 */
export function rotateToward( current: Vec3, desired: Vec3, maxRadians: number ): Vec3 {
    const from = normalize( current );
    const to = normalize( desired );
    const cosAngle = Math.max( -1, Math.min( 1, dot( from, to ) ) );
    const angle = Math.acos( cosAngle );

    if ( angle < 1e-6 || maxRadians <= 0 ) {
        return from;
    }

    if ( angle <= maxRadians ) {
        return to;
    }

    let axis = cross( from, to );
    // Nearly parallel opposite: invent a stable perpendicular axis.
    if ( lengthSq( axis ) < 1e-8 ) {
        const fallback = Math.abs( from.y ) < 0.9 ? vec3( 0, 1, 0 ) : vec3( 1, 0, 0 );
        axis = cross( from, fallback );
    }
    axis = normalize( axis );

    // Rodrigues rotation of `from` around `axis` by maxRadians.
    const sin = Math.sin( maxRadians );
    const cos = Math.cos( maxRadians );
    const axf = cross( axis, from );
    const term3Scale = dot( axis, from ) * ( 1 - cos );

    return normalize( vec3(
        from.x * cos + axf.x * sin + axis.x * term3Scale,
        from.y * cos + axf.y * sin + axis.y * term3Scale,
        from.z * cos + axf.z * sin + axis.z * term3Scale
    ) );
}
