// A tiny client-side router (no library): real URLs via the History API.
//
//   /                  -> redirects to /play
//   /login, /register
//   /play              home: start a game, continue, join with a code
//   /play/local        a new game on this device
//   /play/tutorial     the practice game with the lessons (never saved)
//   /play/:id          a saved game: resumes a local game, or opens the online lobby / game
//   /join/:code        join an online room by its code, then goes to /play/:id
//   /admin             admin panel (administrators only): /admin/users, /admin/users/:id, /admin/games
//   /live              running online games;  /live/:id  watch one (read only)
//   /history           all games;  /history/:id  one game's details;  /history/:id/replay  step through its log;
//   /replay/:id        a finished online game played again on the real board
//
// The node server answers every non-API path with index.html, so each of these also
// works when typed in or reloaded.
import { useSyncExternalStore } from 'react';

const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
window.addEventListener('popstate', emit);

const here = () => window.location.pathname + window.location.search;

export function navigate(path, { replace = false } = {}) {
	if (path === here()) return;
	window.history[replace ? 'replaceState' : 'pushState'](null, '', path);
	emit();
}

export function useLocation() {
	return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, here);
}

const ROUTES = [
	[/^\/$/, 'root'],
	[/^\/login\/?$/, 'login'],
	[/^\/register\/?$/, 'register'],
	[/^\/play\/?$/, 'home'],
	[/^\/play\/online\/?$/, 'home'],
	[/^\/play\/local\/?$/, 'local'],
	[/^\/play\/tutorial\/?$/, 'tutorial'], // before the generic game address, which would read "tutorial" as a room code
	[/^\/play\/([A-Za-z0-9]+)\/?$/, 'game', ['id']],
	[/^\/join\/([A-Za-z0-9]{3,10})\/?$/, 'join', ['code']],
	[/^\/admin\/?$/, 'admin'],
	[/^\/admin\/users\/?$/, 'adminUsers'],
	[/^\/admin\/users\/(\d+)\/?$/, 'adminUser', ['id']],
	[/^\/admin\/games\/?$/, 'adminGames'],
	[/^\/admin\/live\/?$/, 'adminLive'],
	[/^\/admin\/requests\/?$/, 'adminRequests'],
	[/^\/live\/?$/, 'live'],
	[/^\/live\/([A-Za-z0-9]+)\/?$/, 'watch', ['id']],
	[/^\/history\/?$/, 'history'],
	[/^\/history\/([A-Za-z0-9]+)\/?$/, 'historyDetail', ['id']],
	[/^\/history\/([A-Za-z0-9]+)\/replay\/?$/, 'historyReplay', ['id']],
	[/^\/replay\/([A-Za-z0-9]+)\/?$/, 'replay', ['id']],
];

// "/play/12?x=1" -> { name: 'game', params: { id: '12' }, search: URLSearchParams }
export function matchRoute(location) {
	const [path, query = ''] = location.split('?');
	for (const [re, name, keys = []] of ROUTES) {
		const m = re.exec(path);
		if (m) return { name, params: Object.fromEntries(keys.map((k, i) => [k, m[i + 1]])), search: new URLSearchParams(query) };
	}
	return { name: 'notfound', params: {}, search: new URLSearchParams(query) };
}

// The engine (public/engine) keeps its state in page-wide variables, so one page load
// can host one game. This key says which game a URL belongs to ('local' = a new one).
export function gameKey(location) {
	const r = matchRoute(location);
	if (r.name === 'local') return 'local';
	if (r.name === 'tutorial') return 'tutorial';
	if (r.name === 'game' || r.name === 'watch' || r.name === 'replay') return /^\d+$/.test(r.params.id) ? r.params.id : r.params.id.toUpperCase();
	return null;
}

export function Link({ to, children, onClick, ...rest }) {
	return (
		<a
			href={to}
			{...rest}
			onClick={(e) => {
				if (onClick) onClick(e);
				if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
				e.preventDefault();
				navigate(to);
			}}
		>
			{children}
		</a>
	);
}
