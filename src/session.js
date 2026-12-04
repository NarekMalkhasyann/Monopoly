// Saves a running game to the server and restores it later.
//
// How it works
//  - The engine (public/engine/monopoly.js) calls four hooks on `window`:
//      onTurnStart()          between two turns -> we take a snapshot and upload it
//      onGameEvent(text)      every line of the game feed -> kept for the history log
//      onPlayerEliminated(n)  a player went bankrupt -> used for the final ranking
//      onGameEnd(winner)      only one player left -> we upload the result
//  - A snapshot is the plain data the engine keeps (players, squares, card decks).
//    Restoring copies it back and calls the engine's own play(), so the board,
//    money bar and AI turns are drawn by the same code that draws a normal turn.
//  - Uploads are queued one after another. If the network fails, the data stays
//    in memory and is sent with the next checkpoint.

import { api } from './api.js';
import { navigate, gameKey } from './router.jsx';

const PLAYER_FIELDS = ['name', 'color', 'position', 'money', 'creditor', 'jail', 'jailroll',
	'communityChestJailCard', 'chanceJailCard', 'bidding', 'human'];
const SQUARE_FIELDS = ['owner', 'mortgage', 'house', 'hotel', 'landcount'];

const win = window;

// ---- state of the current session --------------------------------------
let gameId = null;        // server id (null until the first checkpoint creates it)
let seats = [];           // [{ seat, name }] as stored on the server
let turnNo = 0;           // how many turns have started in this game (all sessions)
let events = [];          // log lines not uploaded yet
let eliminated = [];      // names, in the order they went bankrupt
let ended = false;
let chain = Promise.resolve();
let status = 'idle';      // idle | saving | saved | offline
let online = null;        // set for online games: { isHost, meName, seats, roomId, send }
let tutorial = false;     // the practice game of /play/tutorial: nothing is saved
let runningKey = null;    // which game this page load is playing ('local', or a game id)
const listeners = new Set();

function setStatus(s) {
	status = s;
	listeners.forEach((fn) => fn(s));
}
// The engine keeps its state in page-wide variables, so a page load can only play one
// game. App.jsx reloads the page when the URL moves to a different game.
export const setTutorialMode = (on) => { tutorial = on; };
export const getRunningKey = () => runningKey;
export const setRunningKey = (key) => { runningKey = key; };

// Online game: the log and the result go over the WebSocket instead of REST (host only).
export function trackOnline(config) {
	online = config;
	gameId = config.roomId;
	seats = config.seats;
	turnNo = 0;
	eliminated = [];
	events = [];
	ended = false;
	runningKey = String(config.key ?? config.roomId);
}

// The end of a game (only one player left): the screen shows the recap. fn({ id, winner })
const endListeners = new Set();
export function subscribeGameEnd(fn) { endListeners.add(fn); return () => endListeners.delete(fn); }

export function subscribeStatus(fn) {
	listeners.add(fn);
	fn(status);
	return () => listeners.delete(fn);
}

// ---- snapshot / restore -------------------------------------------------
export function takeSnapshot() {
	const players = [];
	for (let i = 1; i <= win.pcount; i++) {
		const p = win.player[i];
		const copy = { ai: !p.human };
		PLAYER_FIELDS.forEach((f) => { copy[f] = p[f]; });
		players.push(copy);
	}
	return {
		v: 1,
		turnNo,
		eliminated: [...eliminated],
		pcount: win.pcount,
		turn: win.turn,
		doublecount: win.doublecount,
		players,
		squares: win.square.map((s) => Object.fromEntries(SQUARE_FIELDS.map((f) => [f, s[f]]))),
		communityChest: { deck: [...win.communityChestCards.deck], index: win.communityChestCards.index },
		chance: { deck: [...win.chanceCards.deck], index: win.chanceCards.index },
	};
}

function applySnapshot(snap) {
	win.AITest.count = 0;
	win.pcount = snap.pcount;
	win.turn = snap.turn;
	win.doublecount = snap.doublecount;
	snap.players.forEach((saved, i) => {
		const p = win.player[i + 1];
		PLAYER_FIELDS.forEach((f) => { p[f] = saved[f]; });
		p.index = i + 1;
		if (saved.ai) {
			p.AI = new win.AITest(p);
			p.name = saved.name; // the AI constructor picks a new name; keep the saved one
		} else {
			delete p.AI;
		}
	});
	snap.squares.forEach((saved, i) => Object.assign(win.square[i], saved));
	win.communityChestCards.deck = [...snap.communityChest.deck];
	win.communityChestCards.index = snap.communityChest.index;
	win.chanceCards.deck = [...snap.chance.deck];
	win.chanceCards.index = snap.chance.index;
}

// ---- upload queue -------------------------------------------------------
function enqueue(job) {
	chain = chain.then(job).catch(() => { /* handled inside the job */ });
	return chain;
}

async function ensureGame() {
	if (gameId) return;
	const players = [];
	for (let i = 1; i <= win.pcount; i++) {
		const p = win.player[i];
		players.push({ name: p.name, color: p.color, ai: !p.human });
	}
	const { game } = await api('POST', '/games', { mode: 'local', edition: 'classic', players });
	gameId = game.id;
	seats = game.players.map((p) => ({ seat: p.seat, name: p.name }));
	// The game now has a number: show it in the address bar (/play/local -> /play/12).
	runningKey = String(game.id);
	navigate(`/play/${game.id}`, { replace: true });
}

function checkpoint(snapshot) {
	return enqueue(async () => {
		if (ended) return;
		setStatus('saving');
		const batch = events.splice(0);
		try {
			await ensureGame();
			await api('PUT', `/games/${gameId}/checkpoint`, { snapshot, turn_count: snapshot.turnNo, events: batch });
			setStatus('saved');
		} catch (e) {
			events = batch.concat(events); // keep them for the next try
			setStatus('offline');
		}
	});
}

// Final ranking: the winner first, then the players in reverse order of bankruptcy.
function buildResults(winner) {
	const order = [winner, ...[...eliminated].reverse()]; // rank 1, 2, 3...
	const used = new Set();
	return order.map((name, i) => {
		const seat = seats.find((s) => s.name === name && !used.has(s.seat));
		if (seat) used.add(seat.seat);
		const live = i === 0 ? win.player[1] : null;
		return seat && { seat: seat.seat, rank: i + 1, money: live ? live.money : 0 };
	}).filter(Boolean);
}

function finish(winner) {
	return enqueue(async () => {
		const batch = events.splice(0);
		try {
			await ensureGame();
			const results = buildResults(winner);
			await api('POST', `/games/${gameId}/finish`, { winner_name: winner, turn_count: turnNo, players: results, events: batch });
			setStatus('saved');
		} catch (e) {
			events = batch.concat(events);
			setStatus('offline');
		}
	});
}

// ---- hooks the engine calls ---------------------------------------------
win.onTurnStart = () => {
	if (ended || tutorial) return;
	turnNo += 1;
	if (!runningKey) runningKey = gameKey(window.location.pathname + window.location.search);
	if (online) {
		// Online: no checkpoints (the action list rebuilds the game). The host uploads the log.
		const batch = events.splice(0);
		if (online.isHost && batch.length) online.send({ t: 'log', events: batch, turn_count: turnNo });
		return;
	}
	checkpoint(takeSnapshot());
};
win.onGameEvent = (text) => {
	if (tutorial) return;
	if (online && online.logged > 0) { online.logged -= 1; return; } // replaying a game the server already has the log of
	events.push({ type: 'alert', turn: turnNo, text: String(text).slice(0, 500) });
};
win.onPlayerEliminated = (name) => { eliminated.push(name); };
win.onGameEnd = (winner) => {
	if (tutorial) return;
	ended = true;
	setTimeout(() => endListeners.forEach((fn) => fn({ id: gameId, winner })), 1500); // lets the winner message and the saving start first
	if (online) {
		// The host saves the result. If the host is no longer in the game (removed or bankrupt), the winner saves it
		// (the server accepts the first one and ignores the rest).
		if (online.isHost) online.send({ t: 'log', events: events.splice(0), turn_count: turnNo });
		if (online.isHost || online.meName === winner) online.send({ t: 'end', winner_name: winner, turn_count: turnNo, players: buildResults(winner) });
		return;
	}
	finish(winner);
};

// ---- called by the screens ----------------------------------------------
// Continue a game from the server. Returns after the engine has drawn the turn.
export function resumeGame(game) {
	const snap = game.snapshot;
	if (!snap) throw new Error('This game has no saved position yet.');
	gameId = game.id;
	runningKey = String(game.id);
	// App.jsx hides the side panel while "an online game is loading" (body.online-route). A resumed local game is loaded now,
	// and nothing re-renders the page to lift that, so lift it here.
	document.body.classList.remove('online-route');
	seats = game.players.map((p) => ({ seat: p.seat, name: p.name }));
	turnNo = Math.max((snap.turnNo || 1) - 1, 0); // play() below starts this turn again and counts it
	eliminated = snap.eliminated || [];
	ended = false;
	events = [];

	applySnapshot(snap);
	const $ = win.$;
	$('#setup, #noF5').hide();
	$('#board, #moneybar').show();
	const stats = document.getElementById('stats');
	if (snap.pcount === 2) stats.style.width = '454px';
	else if (snap.pcount === 3) stats.style.width = '686px';
	stats.style.top = '0px';
	stats.style.left = '0px';
	win.play(); // draws the turn exactly like a normal turn change
}
