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
	installDice();
}
