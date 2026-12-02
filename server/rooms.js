// Online rooms: lobby, seats, and the ordered stream of game actions.
//
// "Relay" model: the game engine runs in every player's browser. The server does
// not know the rules; it (1) hands out the random seed, (2) lets only room
// members send actions, (3) gives every action a number (seq) and broadcasts it
// to everyone, in that order, and (4) stores it so a player who refreshes or
// joins late can replay the game from the start.
import { cleanLog } from './log.js';
import { randomBytes, randomInt } from 'node:crypto';
import { now } from './db.js';
import { hashPassword, verifyPassword } from './auth.js';

export const COLORS = ['yellow', 'blue', 'red', 'lime', 'green', 'aqua', 'orange', 'purple',
	'fuchsia', 'teal', 'maroon', 'navy', 'olive', 'silver', 'gray', 'black'];
// Buttons whose clicks are shared between players (see src/online.js).
export const RELAYED = new Set(['nextbutton', 'popupclose', 'popupyes', 'popupno',
	'buybutton', 'payfiftybutton', 'gojfbutton', 'resignbutton',
	// Milestone 3: auctions, trade, building, mortgage, bankruptcy
	'auctionbid', 'auctionpass', 'auctionexit',
	'proposetradebutton', 'accepttradebutton', 'rejecttradebutton', 'canceltradebutton',
	'buyhousebutton', 'sellhousebutton', 'sellpropertybutton', 'mortgagebutton', 'bankunmortgage']);

// Extra data an action may carry; everything is rebuilt from numbers, never copied as is.
function cleanPayload(a) {
	const out = { id: a.id, turn: Number(a.turn) || 0 };
	const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
	if (a.check !== undefined) { const c = int(a.check, -1, 41); if (c !== null) out.check = c; }
	if (a.v !== undefined && a.v !== null) {
		if (typeof a.v === 'number') { const n = int(a.v, -1_000_000, 1_000_000); if (n !== null) out.v = n; }
		else if (typeof a.v === 'object') {
			const t = a.v;
			if (Array.isArray(t.p) && t.p.length === 40) {
				out.v = { i: int(t.i, 1, 8) ?? 0, r: int(t.r, 1, 8) ?? 0, m: int(t.m, -1_000_000, 1_000_000) ?? 0,
					p: t.p.map((x) => int(x, -1, 1) ?? 0), cc: int(t.cc, -1, 1) ?? 0, ch: int(t.ch, -1, 1) ?? 0 };
			}
		}
	}
	return out;
}

const MAX_PLAYERS = 8;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LEAVE_GRACE_MS = 20000;
// A player who has been away this long can be removed from a running game by the others.
const num = (v, d) => (Number(v) > 0 ? Number(v) : d);
const FORFEIT_AFTER_MS = () => num(process.env.FORFEIT_AFTER_MS, 60_000);
// A running game that nobody has had open for this long is marked "abandoned".
const ABANDON_AFTER_MS = () => num(process.env.ABANDON_AFTER_MS, 30 * 60_000);
const SWEEP_EVERY_MS = () => num(process.env.SWEEP_EVERY_MS, 30_000);
// Live auction (online): anyone may bid at any time. The first bid must come within AUCTION_FIRST_MS or the property
// stays with the bank; every new bid restarts AUCTION_BID_MS; the server accepts a bid up to AUCTION_GRACE_MS after
// the clock the players see has run out, so a slow connection does not lose a bid that was sent in time.
const AUCTION_FIRST_MS = () => num(process.env.AUCTION_FIRST_MS, 20_000);
const AUCTION_BID_MS = () => num(process.env.AUCTION_BID_MS, 5_000);
const AUCTION_GRACE_MS = () => (process.env.AUCTION_GRACE_MS === '0' ? 0 : num(process.env.AUCTION_GRACE_MS, 300));
const AUCTION_MAX_BID = 1_000_000;
// A trade offer nobody answers (the other player is away, the tab sleeps) is withdrawn by the server after this time,
// so it can never block everybody's game buttons. The server is the clock; the end is a numbered event like a click.
const TRADE_EXPIRE_MS = () => num(process.env.TRADE_EXPIRE_MS, 60_000);

// The GO salary was $300 from 2026-11-18 09:21 to 20:41 (UTC) and $200 before and after. A game is rebuilt by replaying
// every click in each browser with the engine's current rules, so each game must replay with the salary it was played
// with, or the money differs and the clicks no longer fit the screen ("dropped a stale click", "out of sync").
const GO_300_FROM = '2026-11-18 09:21:00';
const GO_300_UNTIL = '2026-11-18 20:41:00';
// Rule set of new online games: 2 = house and hotel rents halved, new house prices, $300 for stopping on GO; 3 = also no auctions
// when the game began with two players (an unbought property stays with the bank). Games made before keep the rules they were played with.
const RULES_NOW = 3;
// Until this moment (UTC) removing an away player sent each of their properties to auction; after it they go straight back
// to the bank. A game whose first removal happened before it must replay the old way (its saved clicks contain the auctions).
const FORFEIT_TO_BANK_FROM = '2026-11-16 19:35:00';
const goSalaryByDate = (createdAt) => { const t = String(createdAt || ''); return t >= GO_300_FROM && t < GO_300_UNTIL ? 300 : 200; };

export function createRooms(db) {
	// SQL is portable between SQLite and PostgreSQL (see db.js).
	const q = {
		insertGame: (ownerId, code) => db.insert("INSERT INTO games (owner_id, mode, status, room_code, link_by_code, seed, rules, created_at, updated_at) VALUES (?, 'online', 'waiting', ?, 1, NULL, ?, ?, ?)", [ownerId, code, RULES_NOW, now(), now()]),
		codeTaken: (code) => db.get('SELECT 1 AS x FROM games WHERE room_code = ?', [code]),
		gameByCode: (code) => db.get("SELECT * FROM games WHERE room_code = ? AND mode = 'online'", [code]),
		gameById: (id) => db.get("SELECT * FROM games WHERE id = ? AND mode = 'online'", [id]),
		members: (gameId) => db.all('SELECT seat, name, color, user_id FROM game_players WHERE game_id = ? AND user_id IS NOT NULL ORDER BY seat', [gameId]),
		insertMember: (gameId, seat, name, color, userId) => db.run('INSERT INTO game_players (game_id, seat, name, color, is_ai, user_id) VALUES (?, ?, ?, ?, 0, ?)', [gameId, seat, name, color, userId]),
		waitingRoomsOf: (userId) => db.all("SELECT g.id FROM games g JOIN game_players p ON p.game_id = g.id WHERE g.mode = 'online' AND g.status = 'waiting' AND p.user_id = ?", [userId]),
		deleteMember: (gameId, userId) => db.run('DELETE FROM game_players WHERE game_id = ? AND user_id = ?', [gameId, userId]),
		setSeat: (seat, gameId, userId) => db.run('UPDATE game_players SET seat = ? WHERE game_id = ? AND user_id = ?', [seat, gameId, userId]),
		setColor: (color, gameId, userId) => db.run('UPDATE game_players SET color = ? WHERE game_id = ? AND user_id = ?', [color, gameId, userId]),
		setVisibility: (priv, hash, gameId) => db.run('UPDATE games SET is_private = ?, room_password = ? WHERE id = ?', [priv ? 1 : 0, hash, gameId]),
		openRooms: () => db.all("SELECT id FROM games WHERE mode = 'online' AND status = 'waiting' ORDER BY id DESC LIMIT 50"),
		setOwner: (userId, gameId) => db.run('UPDATE games SET owner_id = ? WHERE id = ?', [userId, gameId]),
		activate: (seed, gameId) => db.run("UPDATE games SET status = 'active', seed = ?, updated_at = ? WHERE id = ?", [seed, now(), gameId]),
		deleteGame: (gameId) => db.run('DELETE FROM games WHERE id = ?', [gameId]),
		lastSeq: async (gameId) => (await db.get('SELECT COALESCE(MAX(seq), 0) AS n FROM game_actions WHERE game_id = ?', [gameId])).n,
		insertAction: (gameId, seq, turn, type, text) => db.run('INSERT INTO game_actions (game_id, seq, turn, type, text, created_at) VALUES (?, ?, ?, ?, ?, ?)', [gameId, seq, turn, type, text, now()]),
		logLines: (gameId) => db.all("SELECT turn, text FROM game_actions WHERE game_id = ? AND type = 'alert' ORDER BY seq", [gameId]),
		clicksAfter: (gameId, after) => db.all("SELECT seq, text FROM game_actions WHERE game_id = ? AND type = 'click' AND seq > ? ORDER BY seq", [gameId, after]),
		touch: (turns, gameId) => db.run('UPDATE games SET updated_at = ?, turn_count = ? WHERE id = ?', [now(), turns, gameId]),
		finish: (winner, turns, gameId) => db.run("UPDATE games SET status = 'finished', winner_name = ?, turn_count = ?, finished_at = ?, updated_at = ? WHERE id = ?", [winner, turns, now(), now(), gameId]),
		abandon: (gameId) => db.run("UPDATE games SET status = 'abandoned', updated_at = ? WHERE id = ? AND status IN ('active','waiting')", [now(), gameId]),
		bump: (gameId) => db.run('UPDATE games SET updated_at = ? WHERE id = ?', [now(), gameId]),
		finalPlayer: (money, rank, gameId, seat) => db.run('UPDATE game_players SET final_money = ?, final_rank = ? WHERE game_id = ? AND seat = ?', [money, rank, gameId, seat]),
		staleActive: (cutoffText) => db.all("SELECT id FROM games WHERE mode = 'online' AND status = 'active' AND updated_at < ?", [cutoffText]),
	};

	// Database writes of one room are done one after the other, in the order they were made,
	// while the game itself runs from memory (so a click is relayed at once, not after the write).
	const pending = new Map(); // game id -> its last write, also after the room left memory
	const written = (room, fn) => {
		const job = room.writes.then(fn).catch((e) => console.error('database write failed:', e.message));
		room.writes = job;
		pending.set(room.id, job);
		job.then(() => { if (pending.get(room.id) === job) pending.delete(room.id); });
		return job;
	};

	function tradeClear(room) { clearTimeout(room.offerTimer); room.offerTimer = null; }
	function tradeWatch(room, seq, turn, ms) {
		tradeClear(room);
		room.offerTimer = setTimeout(() => {
			room.offerTimer = null;
			if (room.status === 'active') auctionEvent(room, 0, { id: 'tradeexpire', turn, v: seq });
		}, ms);
		room.offerTimer.unref();
	}
	// After a restart: an offer that was still open gets a new full period.
	async function tradeRecover(room) {
		const row = await db.get("SELECT seq, text FROM game_actions WHERE game_id = ? AND type = 'click' AND (text LIKE '%\"id\":\"proposetradebutton\"%' OR text LIKE '%\"id\":\"accepttradebutton\"%' OR text LIKE '%\"id\":\"rejecttradebutton\"%' OR text LIKE '%\"id\":\"canceltradebutton\"%' OR text LIKE '%\"id\":\"tradeexpire\"%' OR text LIKE '%\"id\":\"forfeit\"%') ORDER BY seq DESC LIMIT 1", [room.id]);
		if (!row) return;
		let o; try { o = JSON.parse(row.text); } catch { return; }
		if (o.a && o.a.id === 'proposetradebutton') tradeWatch(room, row.seq, Number(o.a.turn) || 0, TRADE_EXPIRE_MS());
	}

	// ---- live auction ---------------------------------------------------------
	// The server is the only clock of an auction. Opening, every accepted bid and the end are numbered like clicks
	// (ids "aucopen", "aucbid", "aucend") and stored with them, so every browser, and a player who rejoins, sees the
	// same auction in the same order. The browsers decide nothing about time.
	function auctionEvent(room, seat, a) {
		const action = { seat, a };
		const seq = ++room.seq;
		written(room, async () => { await q.insertAction(room.id, seq, a.turn || 0, 'click', JSON.stringify(action)); await q.bump(room.id); });
		broadcast(room, { t: 'act', seq, ...action });
	}
	function auctionSchedule(room, ms) {
		const au = room.auction;
		clearTimeout(au.timer);
		au.deadline = Date.now() + ms;
		au.timer = setTimeout(() => auctionEnd(room), ms + AUCTION_GRACE_MS());
		au.timer.unref();
	}
	function auctionEnd(room) {
		const au = room.auction;
		if (!au) return;
		clearTimeout(au.timer);
		room.auction = null;
		if (room.status !== 'active') return;
		auctionEvent(room, au.seat < 0 ? 0 : au.seat, { id: 'aucend', n: au.n, turn: au.turn, v: au.high, w: au.seat });
	}
	const auctionStop = (room) => { clearTimeout(room.offerTimer); if (room.auction) { clearTimeout(room.auction.timer); room.auction = null; } };
	// What a browser that (re)joins in the middle of an auction needs to start its own clock.
	const auctionSnapshot = (room) => (room.auction ? { n: room.auction.n, high: room.auction.high, seat: room.auction.seat, remMs: Math.max(0, room.auction.deadline - Date.now()) } : null);
	// After a server restart the clock of a running auction is gone: close it with no sale (the property stays with the bank).
	async function auctionRecover(room) {
		const row = await db.get("SELECT text FROM game_actions WHERE game_id = ? AND type = 'click' AND (text LIKE '%\"id\":\"aucopen\"%' OR text LIKE '%\"id\":\"aucbid\"%' OR text LIKE '%\"id\":\"aucend\"%') ORDER BY seq DESC LIMIT 1", [room.id]);
		if (!row) return;
		let o; try { o = JSON.parse(row.text); } catch { return; }
		room.auctionN = Number(o.a && o.a.n) || 0;
		if (o.a && o.a.id !== 'aucend' && room.status === 'active') {
			auctionEvent(room, 0, { id: 'aucend', n: room.auctionN, turn: Number(o.a.turn) || 0, v: 0, w: -1 });
		}
	}

	/** @type {Map<number, any>} */
	const rooms = new Map();
	const sessions = new Set(); // every open socket {conn, user, room}

	const send = (conn, msg) => { try { conn.send(JSON.stringify(msg)); } catch { /* socket gone */ } };
	// A forced "Pass" (auction clock 15 s) needs 14 s without any click, a forced "End turn" (turn clock 30 s) needs 29 s.
const FORCE_AFTER_MS = (id) => Number(process.env.FORCE_PASS_AFTER_MS) || (id === 'autoend' ? 29_000 : 14_000);
const err = (conn, message, code) => send(conn, { t: 'error', message, ...(code ? { code } : {}) });

	// Wrong room passwords: 5 misses lock that account out of password rooms for 30 seconds.
	const misses = new Map(); // userId -> { n, until }
	const lockedFor = (id) => { const x = misses.get(id); return x && x.until > Date.now() ? Math.ceil((x.until - Date.now()) / 1000) : 0; };
	const failedPassword = (id) => { const x = misses.get(id) || { n: 0, until: 0 }; x.n += 1; if (x.n >= 5) { x.n = 0; x.until = Date.now() + 30_000; } misses.set(id, x); };
	const passwordOk = (id) => misses.delete(id);

	// Shared by "autopass" and "autoend": a present player acts for one who is away.
	function relayFor(s, msg, id) {
		const room = s.room;
		if (!room || room.status !== 'active') return;
		const target = [...room.members.values()].find((m) => m.seat === Number(msg.seat));
		if (!target || target.userId === s.user.id) return;
		// A player whose browser is connected acts for themselves. If they are connected but not acting (they went
		// to the menu, the tab sleeps...), another player may force it, but only when nothing at all has been
		// pressed in this game for a while, so nobody can act for a player who is still thinking.
		if (target.sessions.size > 0 && !(msg.force && Date.now() - (room.lastClickAt || 0) >= FORCE_AFTER_MS(id))) return;
		const key = `${id}|${target.seat}|${Number(msg.turn) || 0}`;
		if (room.lastRelay && room.lastRelay.key === key && Date.now() - room.lastRelay.at < 4000) return;
		room.lastRelay = { key, at: Date.now() };
		const member = room.members.get(s.user.id);
		const action = { seat: member.seat, a: { id, turn: Number(msg.turn) || 0, v: target.seat } };
		room.lastClickAt = Date.now();
		const seq = ++room.seq;
		written(room, async () => { await q.insertAction(room.id, seq, action.a.turn, 'click', JSON.stringify(action)); await q.bump(room.id); });
		broadcast(room, { t: 'act', seq, ...action });
	}

	async function newCode() {
		for (let i = 0; i < 50; i++) {
			let code = '';
			for (let k = 0; k < 5; k++) code += CODE_CHARS[randomInt(CODE_CHARS.length)];
			if (/^[0-9]+$/.test(code)) continue; // a code with no letter would look like a game number in /play/...
			if (!(await q.codeTaken(code))) return code;
		}
		throw new Error('no free room code');
	}

	// ---- loading rooms (also after a server restart) ------------------------
	const loading = new Map(); // game id -> promise, so two players opening the same room load it once
	async function hydrate(row, reread) {
		if (row && pending.has(row.id) && !rooms.has(row.id)) { // a room that was just closed: let its writes finish first
			await pending.get(row.id);
			row = await reread(row.id);
		}
		if (!row || (row.status !== 'waiting' && row.status !== 'active')) return null;
		const known = rooms.get(row.id);
		if (known) return known;
		if (loading.has(row.id)) return loading.get(row.id);
		const job = (async () => {
			const room = {
				id: row.id, code: row.room_code, hostId: row.owner_id, status: row.status, seed: row.seed,
				isPrivate: !!row.is_private, byCode: !!row.link_by_code, pwHash: row.room_password || null,
				rules: row.rules || 1,
				goSalary: goSalaryByDate(row.created_at), // (corrected below from the game's own log when it has a GO line)
				seq: await q.lastSeq(row.id), turnCount: row.turn_count || 0, writes: Promise.resolve(),
				auction: null, auctionN: 0, // the running live auction (see above) and how many were opened
				banned: new Set(), // users the host removed: they cannot come back to this room
				members: new Map(), // userId -> { seat, name, color, sessions:Set }
			};
			// The log of a game that has passed GO says what was paid: "<name> collected a $300 salary for passing GO."
			const goLine = await db.get("SELECT text FROM game_actions WHERE game_id = ? AND type != 'click' AND text LIKE '% salary for passing GO.' ORDER BY seq LIMIT 1", [row.id]);
			const paid = goLine && /collected a \$(\d+) salary/.exec(goLine.text);
			if (paid) room.goSalary = Number(paid[1]);
			const firstForfeit = await db.get("SELECT created_at FROM game_actions WHERE game_id = ? AND type = 'click' AND text LIKE '%\"id\":\"forfeit\"%' ORDER BY seq LIMIT 1", [row.id]);
			room.forfeitToBank = !(firstForfeit && String(firstForfeit.created_at) < FORFEIT_TO_BANK_FROM);
			for (const m of await q.members(row.id)) {
				room.members.set(m.user_id, { userId: m.user_id, seat: m.seat, name: m.name, color: m.color, sessions: new Set(), offlineSince: Date.now() });
			}
			if (row.status === 'active') { await auctionRecover(room); await tradeRecover(room); }
			rooms.set(row.id, room);
			return room;
		})();
		loading.set(row.id, job);
		try { return await job; } finally { loading.delete(row.id); }
	}
	const roomByCode = async (code) => hydrate(await q.gameByCode(String(code || '').toUpperCase().trim()), q.gameById);
	const roomById = async (id) => hydrate(await q.gameById(Number(id)), q.gameById);

	// ---- what clients may see -------------------------------------------------
	function publicRoom(room) {
		return {
			id: room.id, code: room.code, byCode: !!room.byCode, status: room.status, hostId: room.hostId, forfeitAfterMs: FORFEIT_AFTER_MS(),
			isPrivate: !!room.isPrivate, watching: room.watchers ? new Set([...room.watchers].map((w) => w.user.id)).size : 0, // people, not tabs
			goSalary: room.goSalary, forfeitToBank: room.forfeitToBank !== false, rules: room.rules || 1,
			seed: room.status === 'active' ? room.seed : null,
			players: [...room.members.values()].sort((a, b) => a.seat - b.seat).map((m) => ({
				seat: m.seat, userId: m.userId, name: m.name, color: m.color,
				host: m.userId === room.hostId, online: m.sessions.size > 0,
				awayMs: m.sessions.size === 0 && m.offlineSince ? Date.now() - m.offlineSince : 0,
			})),
		};
	}
	function broadcast(room, msg) {
		const text = JSON.stringify(msg);
		// A session that is still joining gets live messages only after its backlog (see attachAndSend).
		const all = [...[...room.members.values()].flatMap((m) => [...m.sessions]), ...(room.watchers || [])]; // players, then spectators
		for (const s of all) { if (s.hold) { s.hold.push(text); continue; } try { s.conn.send(text); } catch { /* gone */ } }
	}
	const broadcastRoom = (room) => broadcast(room, { t: 'room', room: publicRoom(room) });

	// ---- the open-rooms list --------------------------------------------------
	// Rooms that are still waiting for players (private ones are marked with a lock; joining them needs the password). Everybody connected is told when the list may have changed
	// and asks for it again (the list itself is not pushed, so it is always read fresh).
	let changeTimer = null;
	function listChanged() {
		if (changeTimer) return;
		changeTimer = setTimeout(() => {
			changeTimer = null;
			const text = JSON.stringify({ t: 'rooms-changed' });
			for (const s of sessions) { try { s.conn.send(text); } catch { /* gone */ } }
		}, 150);
		changeTimer.unref();
	}
	async function listOpen(userId) {
		const out = [];
		for (const { id } of await q.openRooms()) {
			const room = await roomById(id);
			if (!room || room.status !== 'waiting' || room.members.size === 0 || room.members.has(userId)) continue; // not the rooms you are already in (on any device)
			const host = room.members.get(room.hostId);
			out.push({ id: room.id, code: room.code, byCode: !!room.byCode, isPrivate: !!room.isPrivate, host: host ? host.name : '?', players: room.members.size, max: MAX_PLAYERS,
				colors: [...room.members.values()].sort((a, b) => a.seat - b.seat).map((m) => m.color) });
		}
		return out;
	}

	// ---- membership ----------------------------------------------------------
	function uniqueName(room, wanted) {
		const base = String(wanted || 'Player').trim().slice(0, 16) || 'Player';
		const taken = new Set([...room.members.values()].map((m) => m.name.toLowerCase()));
		if (!taken.has(base.toLowerCase())) return base;
		for (let i = 2; i < 20; i++) {
			const name = `${base.slice(0, 16 - String(i).length - 1)} ${i}`;
			if (!taken.has(name.toLowerCase())) return name;
		}
		return base;
	}

	function addMember(room, user) {
		const used = new Set([...room.members.values()].map((m) => m.color));
		const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
		const m = { userId: user.id, seat: room.members.size + 1, name: uniqueName(room, user.name), color, sessions: new Set(), offlineSince: null };
		written(room, () => q.insertMember(room.id, m.seat, m.name, m.color, user.id));
		room.members.set(user.id, m);
		listChanged();
		return m;
	}

	function attach(session, room) {
		unwatch(session);
		detach(session);
		const m = room.members.get(session.user.id);
		m.sessions.add(session);
		m.offlineSince = null;
		session.room = room;
		return m;
	}

	// A spectator is not a member of the room: it only receives what the room broadcasts and can not send anything into it.
	function unwatch(session) {
		const room = session.watching;
		if (!room) return;
		session.watching = null;
		if (room.watchers) { room.watchers.delete(session); if (room.status === 'active') broadcastRoom(room); }
	}

	function detach(session) {
		const room = session.room;
		if (!room) return;
		session.room = null;
		const m = room.members.get(session.user.id);
		if (!m) return;
		m.sessions.delete(session);
		if (m.sessions.size > 0) return;
		m.offlineSince = Date.now();
		broadcastRoom(room);
		if (room.status === 'waiting') {
			// A tab closed in the lobby: remove the player unless they come back soon.
			const timer = setTimeout(() => {
				const again = room.members.get(session.user.id);
				if (again && again.sessions.size === 0 && room.status === 'waiting') removeMember(room, session.user.id);
			}, LEAVE_GRACE_MS);
			timer.unref();
		}
	}

	function removeMember(room, userId) {
		if (!room.members.has(userId)) return;
		written(room, () => q.deleteMember(room.id, userId));
		room.members.delete(userId);
		listChanged();
		if (room.members.size === 0) {
			written(room, () => q.deleteGame(room.id));
			rooms.delete(room.id);
			return;
		}
		// close the gap in the seat numbers and pass the host role on if needed
		[...room.members.values()].sort((a, b) => a.seat - b.seat).forEach((m, i) => {
			if (m.seat !== i + 1) { m.seat = i + 1; written(room, () => q.setSeat(i + 1, room.id, m.userId)); }
		});
		if (room.hostId === userId) {
			const next = [...room.members.values()].sort((a, b) => a.seat - b.seat)[0];
			room.hostId = next.userId;
			written(room, () => q.setOwner(next.userId, room.id));
		}
		broadcastRoom(room);
	}

	// ---- message handlers ------------------------------------------------------
	async function joinedPayload(room, member, after) {
		const msg = { t: 'joined', room: publicRoom(room), you: member ? { seat: member.seat, userId: member.userId } : null, ...(member ? {} : { spectator: true }) };
		if (room.status === 'active') {
			await room.writes; // everything already relayed must be readable before we answer
			msg.actions = (await q.clicksAfter(room.id, Number(after) || 0)).map((r) => ({ seq: r.seq, ...JSON.parse(r.text) }));
			// how many log lines the server already has: the host's browser, replaying the game, must not send those again
			msg.logged = cleanLog(await q.logLines(room.id)).length;
			msg.auction = auctionSnapshot(room);
		}
		return msg;
	}

	// Adds the session to the room and answers with the room plus the clicks it missed. Clicks relayed
	// while the backlog is being read from the database are held back and sent right after it, in order;
	// otherwise a live click could arrive first and the client would then drop the older backlog clicks.
	async function attachAndSend(s, room, m, after) {
		attach(s, room);
		s.hold = [];
		try {
			const payload = await joinedPayload(room, m, after);
			send(s.conn, payload);
			const upTo = (payload.actions || []).reduce((mx, a) => Math.max(mx, a.seq), Number(after) || 0);
			const held = s.hold; s.hold = null;
			for (const text of held) {
				let seq = 0;
				try { const o = JSON.parse(text); if (o.t === 'act') seq = o.seq; } catch { /* keep it */ }
				if (!seq || seq > upTo) { try { s.conn.send(text); } catch { /* gone */ } }
			}
		} finally { s.hold = null; }
	}

	// One account, one waiting room: the same account on a second device cannot open or enter a different room
	// while it already has one (the first device's room). Returns that room, or null.
	async function otherWaitingRoom(s, except) {
		for (const { id } of await q.waitingRoomsOf(s.user.id)) {
			if (s.room && s.room.id === id) continue; // this very connection: it leaves that room itself when it switches
			if (except && except.id === id) continue;
			const room = await roomById(id);
			const m = room && room.status === 'waiting' ? room.members.get(s.user.id) : null;
			if (!m) continue;
			if ([...m.sessions].some((x) => x !== s)) return room; // another device is in it right now
			removeMember(room, s.user.id); // nobody is in it any more (the tab was closed): the old seat just goes
		}
		return null;
	}
	const busyMessage = (room) => `Your account already has an open room (${room.code}), probably on another device. Leave it there first.`;

	// the role is read fresh, so an approval (or a later change) works without logging in again
	const notApproved = async (s) => (await db.get('SELECT role FROM users WHERE id = ?', [s.user.id]))?.role === 'not-approved';

	const handlers = {
		async create(s) {
			if (await notApproved(s)) return err(s.conn, "You don't have access to start or join games, wait until your account is approved", 'not-approved');
			const other = await otherWaitingRoom(s);
			if (other) return err(s.conn, busyMessage(other), 'busy');
			if (s.room) leaveRoom(s);
			const code = await newCode();
			const id = await q.insertGame(s.user.id, code);
			const room = await roomById(id);
			const m = addMember(room, s.user);
			await attachAndSend(s, room, m);
		},

		// By code (new player or returning) or by game id (returning member only).
		async join(s, msg) {
			if (await notApproved(s)) return err(s.conn, "You don't have access to start or join games, wait until your account is approved", 'not-approved');
			const room = msg.code ? await roomByCode(msg.code) : await roomById(msg.gameId);
			if (!room) return err(s.conn, msg.code ? 'No room with this code' : 'This online game is not available');
			let m = room.members.get(s.user.id);
			// Entering by code a room this account is already in while another of its devices is inside = a second device. A returning
			// player uses the game (history / refresh) instead, which stays allowed.
			if (m && msg.code && room.status === 'waiting' && [...m.sessions].some((x) => x !== s)) return err(s.conn, 'Your account is already in this room, probably on another device.', 'busy');
			if (!m) {
				if (!msg.code) return err(s.conn, 'You are not a player in this game');
				if (room.status !== 'waiting') return err(s.conn, 'This game has already started');
				if (room.banned && room.banned.has(s.user.id)) return err(s.conn, 'The host removed you from this room.', 'kicked');
				const other = await otherWaitingRoom(s, room);
				if (other) return err(s.conn, busyMessage(other), 'busy');
				if (room.members.size >= MAX_PLAYERS) return err(s.conn, 'This room is full');
				if (room.isPrivate) {
					const wait = lockedFor(s.user.id);
					if (wait) return err(s.conn, `Too many wrong passwords. Try again in ${wait} seconds.`, 'locked');
					if (!msg.password) return err(s.conn, 'This room is private. Enter its password.', 'password');
					if (!room.pwHash || !verifyPassword(String(msg.password).slice(0, 100), room.pwHash)) {
						failedPassword(s.user.id);
						return err(s.conn, 'Wrong password', 'password');
					}
					passwordOk(s.user.id);
				}
				if (s.room && s.room !== room) leaveRoom(s); // joining another room from a lobby: leave the old one
				m = addMember(room, s.user);
			}
			await attachAndSend(s, room, m, msg.after);
			broadcastRoom(room);
		},

		// Watching a running online game: the same messages a player gets, but read only. Public rooms for everybody (unless an
		// admin switched Live games off), every room for admins. A player of the game just joins it as a player.
		async watch(s, msg) {
			if (await notApproved(s)) return err(s.conn, "You don't have access to games, wait until your account is approved", 'not-approved');
			const room = await roomById(msg.gameId);
			if (!room || room.status !== 'active') return err(s.conn, 'This game is not being played right now', 'gone');
			if (room.members.has(s.user.id)) return handlers.join(s, { gameId: room.id, after: msg.after });
			const u = await db.get('SELECT role FROM users WHERE id = ?', [s.user.id]);
			if (!u || u.role !== 'admin') {
				if (room.isPrivate) return err(s.conn, 'This room is private: it can not be watched', 'private');
				const on = ((await db.get("SELECT value FROM settings WHERE key = 'liveGames'")) || {}).value !== 'off';
				if (!on) return err(s.conn, 'Live games are switched off', 'off');
			}
			if (s.room) leaveRoom(s);
			if (s.watching && s.watching !== room) unwatch(s);
			if (!room.watchers) room.watchers = new Set();
			const first = !room.watchers.has(s);
			room.watchers.add(s); s.watching = room;
			s.hold = [];
			try {
				const payload = await joinedPayload(room, null, msg.after);
				send(s.conn, payload);
				const upTo = (payload.actions || []).reduce((mx, a) => Math.max(mx, a.seq), Number(msg.after) || 0);
				const held = s.hold; s.hold = null;
				for (const text of held) {
					let seq = 0;
					try { const o = JSON.parse(text); if (o.t === 'act') seq = o.seq; } catch { /* keep it */ }
					if (!seq || seq > upTo) { try { s.conn.send(text); } catch { /* gone */ } }
				}
			} finally { s.hold = null; }
			if (first) broadcastRoom(room);
		},

		leave(s) { unwatch(s); leaveRoom(s); send(s.conn, { t: 'left' }); },

		color(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'waiting') return;
			const color = String(msg.color || '').toLowerCase();
			if (!COLORS.includes(color)) return err(s.conn, 'Unknown colour');
			if ([...room.members.values()].some((m) => m.userId !== s.user.id && m.color === color)) return err(s.conn, 'That colour is taken');
			room.members.get(s.user.id).color = color;
			written(room, () => q.setColor(color, room.id, s.user.id));
			broadcastRoom(room);
		},

		// The host removes a player from a waiting room. The player is told, goes back to the Play page and cannot
		// re-enter this room.
		kick(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'waiting') return;
			if (room.hostId !== s.user.id) return err(s.conn, 'Only the host can remove players');
			const id = Number(msg.userId);
			const m = room.members.get(id);
			if (!m || id === room.hostId) return err(s.conn, 'That player is not in this room');
			for (const t of m.sessions) { t.room = null; try { t.conn.send(JSON.stringify({ t: 'kicked', message: 'The host removed you from the room.' })); } catch { /* gone */ } }
			m.sessions.clear();
			room.banned.add(id);
			removeMember(room, id);
			broadcastRoom(room);
		},

		// The host makes a waiting room public (listed, anybody can join) or private (not listed, needs a password).
		visibility(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'waiting') return;
			if (room.hostId !== s.user.id) return err(s.conn, 'Only the host can change this');
			if (msg.private) {
				const pw = String(msg.password || '');
				if (pw.length < 4 || pw.length > 40) return err(s.conn, 'The password needs 4 to 40 characters', 'password');
				room.isPrivate = true;
				room.pwHash = hashPassword(pw);
			} else {
				room.isPrivate = false;
				room.pwHash = null;
			}
			const priv = room.isPrivate, hash = room.pwHash;
			written(room, () => q.setVisibility(priv, hash, room.id));
			broadcastRoom(room);
			listChanged();
		},

		start(s) {
			const room = s.room;
			if (!room || room.status !== 'waiting') return;
			if (room.hostId !== s.user.id) return err(s.conn, 'Only the host can start the game');
			if (room.members.size < 2) return err(s.conn, 'At least 2 players are needed');
			room.seed = randomBytes(4).readUInt32BE();
			room.status = 'active';
			const seed = room.seed;
			written(room, () => q.activate(seed, room.id));
			broadcast(room, { t: 'started', room: publicRoom(room) });
			listChanged();
		},

		// A shared button click. The sender must be a member of an active game.
		// Whose turn it is is decided by the engine in the browsers, so the server
		// can only check membership (cheating is not prevented; see README).
		act(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'active') return;
			const a = msg.a || {};
			if (!RELAYED.has(a.id)) return err(s.conn, 'Unknown action');
			const member = room.members.get(s.user.id);
			const action = { seat: member.seat, a: cleanPayload(a) };
			room.lastClickAt = Date.now();
			const seq = ++room.seq;
			written(room, async () => { await q.insertAction(room.id, seq, action.a.turn, 'click', JSON.stringify(action)); await q.bump(room.id); });
			broadcast(room, { t: 'act', seq, ...action });
			if (a.id === 'proposetradebutton') tradeWatch(room, seq, action.a.turn, TRADE_EXPIRE_MS());
			else if (a.id === 'rejecttradebutton' || a.id === 'canceltradebutton') tradeClear(room);
		},

		// Live auction. Every browser's engine reaches the start of the same auction at the same point of the click order and
		// reports it with its running number; the first report counts, the others (same number) are ignored.
		'auction-open'(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'active' || !room.members.has(s.user.id)) return;
			const n = Number(msg.n);
			if (room.auction || !Number.isInteger(n) || n <= room.auctionN) return; // (a browser's count may run ahead of the server's, never behind)
			room.auctionN = n;
			room.auction = { n, turn: Number(msg.turn) || 0, high: 0, seat: -1, deadline: 0, timer: null };
			auctionSchedule(room, AUCTION_FIRST_MS());
			auctionEvent(room, room.members.get(s.user.id).seat, { id: 'aucopen', n, turn: room.auction.turn, rem: AUCTION_FIRST_MS() });
		},

		'auction-bid'(s, msg) {
			const room = s.room;
			const au = room && room.auction;
			if (!au || room.status !== 'active') return;
			const member = room.members.get(s.user.id);
			if (!member || Number(msg.n) !== au.n) return;
			const amount = Number(msg.amount);
			if (!Number.isInteger(amount) || amount < 1 || amount > AUCTION_MAX_BID) return err(s.conn, 'That is not a valid bid');
			if (amount <= au.high) return err(s.conn, `Someone bid $${au.high}. Bid more.`, 'auction-low');
			if (Date.now() > au.deadline + AUCTION_GRACE_MS()) return; // the clock ran out; the end is on its way
			au.high = amount;
			au.seat = member.seat;
			auctionSchedule(room, AUCTION_BID_MS());
			auctionEvent(room, member.seat, { id: 'aucbid', n: au.n, turn: au.turn, v: amount, rem: AUCTION_BID_MS() });
		},

		// Remove a player who has been away for a while (their turn would block everybody).
		forfeit(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'active') return;
			const target = [...room.members.values()].find((m) => m.seat === Number(msg.seat));
			if (!target || target.userId === s.user.id) return err(s.conn, 'Cannot remove this player');
			if (target.sessions.size > 0 || !target.offlineSince || Date.now() - target.offlineSince < FORFEIT_AFTER_MS()) {
				return err(s.conn, 'This player is not away long enough yet');
			}
			// Only the host removes players. (If the host is away too, nobody could, and the game would be stuck: then anybody may.)
			const host = room.members.get(room.hostId);
			const hostAway = !!host && host.sessions.size === 0 && !!host.offlineSince && Date.now() - host.offlineSince >= FORFEIT_AFTER_MS();
			if (room.hostId !== s.user.id && !hostAway) return err(s.conn, 'Only the host can remove players');
			const member = room.members.get(s.user.id);
			const action = { seat: member.seat, a: { id: 'forfeit', turn: Number(msg.turn) || 0, v: target.seat } };
			const seq = ++room.seq;
			written(room, async () => { await q.insertAction(room.id, seq, action.a.turn, 'click', JSON.stringify(action)); await q.bump(room.id); });
			broadcast(room, { t: 'act', seq, ...action });
		},

		// The auction timer (autopass) or the turn timer (autoend) of a player who is not there ran out: another player
		// presses "Pass" / "End turn" for them (their own browser cannot). Every connected browser may send this, so repeats are dropped.
		autopass(s, msg) { return relayFor(s, msg, 'autopass'); },
		autoend(s, msg) { return relayFor(s, msg, 'autoend'); },

		// The host ends a running game without a winner.
		abandon(s) {
			const room = s.room;
			if (!room || room.status !== 'active') return;
			if (room.hostId !== s.user.id) return err(s.conn, 'Only the host can abandon the game');
			abandonRoom(room);
		},

		// The host's browser uploads the readable game log (shown in History).
		log(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'active' || room.hostId !== s.user.id) return;
			let seq = room.seq;
			const events = Array.isArray(msg.events) ? msg.events.slice(0, 200) : [];
			// log lines share the seq counter with actions (clients only look at 'click' rows)
			const rows = events.map((e) => [++seq, Number(e.turn) || 0, String(e.text || '').slice(0, 500)]);
			room.seq = seq;
			const turns = Number(msg.turn_count) || room.turnCount;
			written(room, async () => {
				for (const [n, turn, text] of rows) await q.insertAction(room.id, n, turn, 'alert', text);
				await q.touch(turns, room.id);
			});
		},

		// The host's browser ends the game when one player is left. If the host is already out of the game, the winner's
		// browser does it: a member may end the game when the winner it names is themself (the first message counts).
		end(s, msg) {
			const room = s.room;
			if (!room || room.status !== 'active') return;
			const me = room.members.get(s.user.id);
			if (room.hostId !== s.user.id && !(me && me.name === String(msg.winner_name || ''))) return;
			room.status = 'finished';
			const winner = String(msg.winner_name || '').slice(0, 16) || null;
			const turns = Number(msg.turn_count) || room.turnCount;
			const results = Array.isArray(msg.players) ? msg.players : [];
			written(room, async () => {
				await q.finish(winner, turns, room.id);
				for (const r of results) await q.finalPlayer(Math.round(Number(r.money) || 0), Number(r.rank) || null, room.id, Number(r.seat));
			});
			auctionStop(room);
			broadcast(room, { t: 'ended', room: publicRoom(room) });
			rooms.delete(room.id);
		},
	};

	function abandonRoom(room) {
		room.status = 'abandoned';
		auctionStop(room);
		written(room, () => q.abandon(room.id));
		broadcast(room, { t: 'ended', room: publicRoom(room) });
		rooms.delete(room.id);
	}

	// Games nobody has opened for a long time are marked abandoned (also after a server restart).
	async function sweep() {
		const cutoff = Date.now() - ABANDON_AFTER_MS();
		for (const room of [...rooms.values()]) {
			if (room.status !== 'active') continue;
			const people = [...room.members.values()];
			if (people.some((m) => m.sessions.size > 0)) continue;
			if (people.every((m) => (m.offlineSince || 0) < cutoff)) abandonRoom(room);
		}
		// rooms that are not loaded (server restarted): judge by the last save
		try {
			for (const g of await q.staleActive(now(cutoff))) if (!rooms.has(g.id)) await q.abandon(g.id);
		} catch (e) { console.error('sweep failed:', e.message); }
	}
	const sweeper = setInterval(sweep, SWEEP_EVERY_MS());
	sweeper.unref();

	function leaveRoom(s) {
		const room = s.room;
		if (!room) return;
		detach(s);
		if (room.status === 'waiting') removeMember(room, s.user.id);
	}

	// Everything a browser needs to replay an online game (any status: a finished or abandoned game that was taken up again is "active" for a while) on the real board: the settings the game was played
	// with, the players, every stored click in order, and the written log (for "Turn 12 - Anna rolled 7").
	async function replay(gameId) {
		const row = await q.gameById(Number(gameId));
		if (!row || row.mode !== 'online' || !row.seed) return null;
		const goLine = await db.get("SELECT text FROM game_actions WHERE game_id = ? AND type != 'click' AND text LIKE '% salary for passing GO.' ORDER BY seq LIMIT 1", [row.id]);
		const paid = goLine && /collected a \$(\d+) salary/.exec(goLine.text);
		const firstForfeit = await db.get("SELECT created_at FROM game_actions WHERE game_id = ? AND type = 'click' AND text LIKE '%\"id\":\"forfeit\"%' ORDER BY seq LIMIT 1", [row.id]);
		const clicks = (await q.clicksAfter(row.id, 0)).map((r) => ({ seq: r.seq, ...JSON.parse(r.text) }));
		if (!clicks.length) return null;
		return {
			room: {
				id: row.id, code: row.room_code, byCode: !!row.link_by_code, status: 'active', hostId: null, seed: row.seed, rules: row.rules || 1,
				goSalary: paid ? Number(paid[1]) : goSalaryByDate(row.created_at),
				forfeitToBank: !(firstForfeit && String(firstForfeit.created_at) < FORFEIT_TO_BANK_FROM),
				// every player of the game, also one whose account was deleted since (user_id is empty then): the clicks name seats
				players: (await db.all('SELECT seat, name, color, user_id FROM game_players WHERE game_id = ? ORDER BY seat', [row.id])).map((m) => ({ seat: m.seat, userId: m.user_id, name: m.name, color: m.color })),
			},
			clicks,
			log: cleanLog(await db.all("SELECT seq, turn, type, text, created_at FROM game_actions WHERE game_id = ? AND type != 'click' ORDER BY seq", [row.id])).map((e) => ({ seq: e.seq, turn: e.turn, type: e.type, text: e.text })),
			winner: row.winner_name || null,
		};
	}

	return {
		publicRoom,
		listOpen,
		replay,
		connect(conn, user) {
			const session = { conn, user, room: null };
			sessions.add(session);
			send(conn, { t: 'hello', user: { id: user.id, name: user.name } });
			// Messages of one connection are handled one after the other, even though handlers may wait for the database.
			session.queue = Promise.resolve();
			conn.on('message', (text) => {
				let msg;
				try { msg = JSON.parse(text); } catch { return err(conn, 'Bad message'); }
				const fn = msg && typeof msg.t === 'string' && Object.hasOwn(handlers, msg.t) ? handlers[msg.t] : null;
				if (!fn) return err(conn, 'Unknown message');
				session.queue = session.queue.then(() => fn(session, msg)).catch((e) => { console.error(e); err(conn, 'Server error'); });
			});
			conn.on('close', () => { session.queue = session.queue.then(() => { sessions.delete(session); unwatch(session); detach(session); }); });
		},
		sweep,
		connections: () => [...sessions].map((s) => s.conn),
		// A player of an abandoned online game (nobody was there for a while, or it was ended) brings it back: it is "active" again,
		// with all clicks kept, so everybody can rejoin and play on. Returns false if the game is not an abandoned one of theirs.
		async resume(id, userId) {
			if (pending.has(id)) await pending.get(id);
			const g = await q.gameById(id);
			if (!g || g.status !== 'abandoned') return false;
			if (!(await q.members(id)).some((m) => m.user_id === userId)) return false;
			await db.run("UPDATE games SET status = 'active', updated_at = ? WHERE id = ? AND status = 'abandoned'", [now(), id]);
			return true;
		},
		// For the admin's "Live" tab: online games in progress that have at least one player connected right now.
		live() {
			const out = [];
			for (const room of rooms.values()) {
				if (room.status !== 'active') continue;
				const players = [...room.members.values()].sort((a, b) => a.seat - b.seat).map((m) => ({
					seat: m.seat, userId: m.userId, name: m.name, color: m.color, online: m.sessions.size > 0,
					awayMs: m.sessions.size === 0 && m.offlineSince ? Date.now() - m.offlineSince : 0,
				}));
				if (!players.some((p) => p.online)) continue;
				out.push({ id: room.id, code: room.code, byCode: !!room.byCode, isPrivate: !!room.isPrivate, moves: room.seq, turns: room.turnCount || 0, idleMs: room.lastClickAt ? Date.now() - room.lastClickAt : null, players });
			}
			return out.sort((a, b) => a.id - b.id);
		},
		// An admin ends a running online game for everybody (same result as the host abandoning it). Returns false if there was nothing to end.
		async adminAbandon(id) {
			const room = rooms.get(id);
			if (room) { if (room.status !== 'active') return false; abandonRoom(room); return true; }
			const g = await db.get("SELECT status FROM games WHERE id = ? AND mode = 'online'", [id]);
			if (!g || g.status !== 'active') return false;
			await q.abandon(id);
			return true;
		},
	};
}
