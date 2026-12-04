// State of the live auction (online games only). The server keeps the clock; this store only mirrors what the
// numbered events "aucopen", "aucbid" and "aucend" say (they are applied in order by src/onlineGame.js).
import { send } from './online.js';
import { play } from './sound.js';

const CLOSED = { open: false, n: 0, index: 0, high: 0, bidder: null, history: [], startedAt: 0, totalMs: 0, deadlineAt: 0, hint: '', pending: 0 };
let state = CLOSED;
const listeners = new Set();
// "going once" 3 s and "going twice" 1.5 s before the clock runs out; every new bid starts the clock again
let goingTimers = [];
const stopGoing = () => { goingTimers.forEach(clearTimeout); goingTimers = []; };
function scheduleGoing(remMs) {
	stopGoing();
	const n = state.n;
	const at = (ms, name) => { if (remMs > ms + 200) goingTimers.push(setTimeout(() => { if (state.open && state.n === n) play(name); }, remMs - ms)); };
	at(3000, 'going1');
	at(1500, 'going2');
}
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()); };

export const getLiveAuction = () => state;
export const subscribeLiveAuction = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// The engine reached the start of auction number n (every browser does, at the same point of the game).
// Every browser reports it; the first report counts. It is sent again a few times if the server has not answered
// (a lost message, a slow start), so the auction can never stay at "Starting..." for good.
let retry = 0;
export function engineOpened({ index, n, turn }) {
	set({ ...CLOSED, open: true, n, index, hint: '' });
	clearInterval(retry);
	let tries = 0;
	const report = () => send({ t: 'auction-open', n, turn }).catch(() => {});
	report();
	retry = setInterval(() => {
		const s = state;
		if (!s.open || s.deadlineAt > 0 || s.n !== n || ++tries > 6) { clearInterval(retry); return; }
		report();
	}, 1500);
}
// The server says it is open: the clock starts, remMs is what is left.
export function serverOpened(remMs, n) { play('aucopen'); set({ n, startedAt: Date.now(), totalMs: remMs, deadlineAt: Date.now() + remMs, hint: '' }); scheduleGoing(remMs); }
export function serverBid({ bidder, amount, remMs }) {
	play('bid');
	set({ high: amount, bidder, history: [{ bidder, amount, at: Date.now() }, ...state.history], startedAt: Date.now(), totalMs: remMs, deadlineAt: Date.now() + remMs, pending: 0 });
	scheduleGoing(remMs);
}
// A browser that joined in the middle of an auction: what the server still has left.
export function serverSnapshot({ remMs }) { set({ startedAt: Date.now(), totalMs: Math.max(remMs, state.high ? 5000 : 20000), deadlineAt: Date.now() + remMs }); scheduleGoing(remMs); }
// Local practice (the tutorial): there is no server, so a small simulation in src/tutorial/auction.js plays its part.
// It gets the player's bids and says who "me" is; everything else (clock, bids, history) is drawn from this store as usual.
let local = null;
export const setLocalAuction = (handler) => { local = handler; };
export const localMe = () => (local ? local.me : 0);
export function localOpen({ index, n }) { set({ ...CLOSED, open: true, n, index, hint: '' }); }
export const close = () => { clearInterval(retry); stopGoing(); set(CLOSED); };
export const showHint = (hint) => set(hint ? { hint, pending: 0 } : { hint });

// The player pressed a bid button: step is how much to add. It is added to the highest bid or, when the player
// clicks fast and the server has not answered yet, to their own last bid (so the second click is not "too low").
export function placeBid(step) {
	if (!state.open || document.body.classList.contains('spectating')) return; // (a replay or a spectator only watches)
	const amount = Math.max(state.high, state.pending) + step;
	if (local) { local.bid(amount); return; }
	set({ pending: amount, hint: '' });
	send({ t: 'auction-bid', n: state.n, amount }).catch(() => {});
}
