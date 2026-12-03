// SQLite stores UTC as "YYYY-MM-DD HH:MM:SS"; turn it into a local date string.
export function fmtDate(s) {
	if (!s) return '';
	const d = new Date(String(s).replace(' ', 'T') + 'Z');
	return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// What goes in the address for a game: its room code (new online games) or its number (older games, local games).
export const gameRef = (g) => ((g.byCode || g.by_code) && (g.code || g.room_code)) || g.id;
