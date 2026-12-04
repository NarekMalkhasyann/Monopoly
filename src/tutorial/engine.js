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

// The computer's answer in the trade lesson: accepts when it gets at least what it gives (cash + property prices), otherwise declines.
export function scriptTrade() {
	[2, 3].forEach((n) => {
		win.player[n].AI.acceptTrade = (t) => {
			let value = t.getMoney();
			for (let i = 0; i < 40; i++) value += t.getProperty(i) * win.square[i].price;
			return value >= 0;
		};
	});
}

// forceDice(a, b): the next roll shows a and b. forceNext(a, b): the roll after that, and so on (the second computer).
export const forceDice = (a, b) => { forced = [a, b]; };
export const forceNext = (a, b) => { forced.push(a, b); };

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
	set('playernumber', '3');
	set('player1name', 'You'); set('player1ai', '0'); set('player1color', 'Yellow');
	set('player2name', 'Computer 1'); set('player2ai', '1'); set('player2color', 'Blue');
	set('player3name', 'Computer 2'); set('player3ai', '1'); set('player3color', 'Green');
	win.seededRandom = () => 0;
	try { win.setup(); } finally { delete win.seededRandom; }
	win.player[2].name = 'Computer 1'; // the engine gave the computers "AI Test" names
	win.player[3].name = 'Computer 2';
	if (win.updateMoney) win.updateMoney();
	installDice();
	quietDialogs();
}
