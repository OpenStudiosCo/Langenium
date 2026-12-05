/**
 * Resolve a human-readable combatant name from a mesh.
 */

export function combatantDisplayName( mesh: any ): string {
    if ( ! mesh ) {
        return 'Unknown';
    }

    if ( mesh.userData && mesh.userData.objectClass === 'player' ) {
        return 'Player';
    }

    if ( mesh.name === 'Player Ship' ) {
        return 'Player';
    }

    if ( mesh.name && mesh.name !== 'Bot Ship' && mesh.name !== 'Missile' ) {
        return mesh.name;
    }

    if ( mesh.userData && mesh.userData.config && mesh.userData.config.name ) {
        return mesh.userData.config.name;
    }

    if ( mesh.userData && mesh.userData.objectClass === 'bot' ) {
        return 'Pirate';
    }

    return mesh.name || 'Unknown';
}
