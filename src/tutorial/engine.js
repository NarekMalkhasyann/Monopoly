// What the tutorial needs from the game engine (public/engine/monopoly.js):
// start a practice game, fix the next dice, hand out a property.

const win = window;
let forced = [];

// The engine rolls with game.rollDice(), which draws from window.seededRandom (the hook online games use).
// For a scripted roll we point it at the wanted numbers for one call only.
function installDice() {
	const g = win.game;
	if (!g || g.scriptedDice) return;
	const real = g.rollDice;
	g.rollDice = function () {
		if (forced.length >= 2) {
			const values = forced.splice(0, 2).map((d) => (d - 0.5) / 6);
			const before = win.seededRandom;
			win.seededRandom = () => values.shift();
			try { real.call(g); } finally { win.seededRandom = before; }
		} else {
			real.call(g);
		}
	};
	g.scriptedDice = true;
}

// Local-game pop-ups that would be native browser dialogs (the engine's "AI passed", "are you sure?") go to the board feed / are accepted.
function quietDialogs() {
	win.alert = (m) => { if (win.addAlert) win.addAlert(String(m), 'auction'); };
	win.confirm = () => true;
}

// The computer's bidding for the auction lesson: first bid $20, then +$10, at most `max` bids, never above the price.
export function scriptAuction(max = 10) {
	let n = 0;
	win.player[2].AI.bid = (prop, current) => {
		const cap = win.square[prop].price;
		const bid = current === 0 ? 20 : current + 10;
		if (n >= max || bid > cap) return -1;
		n++;
		return bid;
	};
}

// The computer's answer in the trade lesson: accepts when it gets at least what it gives (cash + property prices), otherwise declines.
export function scriptTrade() {
	win.player[2].AI.acceptTrade = (t) => {
		let value = t.getMoney();
		for (let i = 0; i < 40; i++) value += t.getProperty(i) * win.square[i].price;
		return value >= 0;
	};
}

// Counts the bids the player makes in the auction window (ctx.bids); the engine keeps the auction state private.
export function countBids(ctx) {
	const g = win.game;
	if (g.bidsCounted) return;
	g.bidsCounted = true;
	const real = g.auctionBid;
	g.auctionBid = function (bid) {
		const input = document.getElementById('bid');
		const typed = bid || (input ? parseInt(input.value, 10) : NaN);
		const highest = parseInt((document.getElementById('highestbid') || {}).textContent, 10) || 0;
		const mine = g.getCurrentBidder() === 1;
		const result = real.apply(this, arguments);
		if (mine && typed > highest) ctx.bids = (ctx.bids || 0) + 1;
		return result;
	};
}

export const forceDice = (a, b) => { forced = [a, b]; };

// Make `who` the owner of square `index`, drawn the way a purchase is (no money changes hands).
export function give(index, who) {
	win.square[index].owner = who;
	if (win.updateOwned) win.updateOwned();
	if (win.updateMoney) win.updateMoney();
	const set = win.square[index].group && win.square[index].group.length >= 2 && win.square[index].group.every((i) => win.square[i].owner === who)
		? win.square[index].group.slice().sort((x, y) => x - y) : null;
	if (win.fxBought) win.fxBought(index, win.player[who].color, set);
}

// Two players, you first. A fixed "random" during setup keeps the seats in order (player 1 = you).
export function startPractice() {
	const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
	set('playernumber', '2');
	set('player1name', 'You'); set('player1ai', '0'); set('player1color', 'Yellow');
	set('player2name', 'Computer'); set('player2ai', '1'); set('player2color', 'Blue');
	win.seededRandom = () => 0;
	try { win.setup(); } finally { delete win.seededRandom; }
	win.player[2].name = 'Computer'; // the engine gave it an "AI Test" name
	if (win.updateMoney) win.updateMoney();
	installDice();
	quietDialogs();
}
