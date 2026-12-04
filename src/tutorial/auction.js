// The live auction of online games, played offline for the tutorial: the player (player 1) and the computers bid at the
// same time, every new bid restarts a 5 s clock, and the highest bid that nobody beats wins. The window itself is the
// normal LiveAuction component; this file plays the server's part (clock, computer bidders, the end).
import { localOpen, serverOpened, serverBid, close, setLocalAuction } from '../liveAuction.js';

const win = window;
const START_MS = 20000; // no bid yet
const BID_MS = 5000;    // after every bid
const MAX_COMPUTER_BIDS = 10; // the computers give up after this many bids in total

export function installLocalAuction(ctx) {
	let a = null; // the running auction
	const stop = () => { if (a) { clearTimeout(a.end); clearTimeout(a.bot); a = null; } };

	const finish = (n) => {
		if (!a || a.n !== n) return;
		const winner = a.bidder, amount = a.high;
		stop();
		close();
		win.game.liveAuctionEnd(winner ? winner.idx : 0, amount);
	};
	const restartClock = () => { clearTimeout(a.end); const n = a.n; a.end = setTimeout(() => finish(n), BID_MS); };

	const place = (idx, amount) => {
		if (!a || amount <= a.high) return false;
		const who = win.player[idx];
		a.high = amount; a.bidder = { ...who, idx, name: who.name, color: who.color };
		serverBid({ bidder: a.bidder, amount, remMs: BID_MS });
		restartClock();
		scheduleBot();
		return true;
	};

	// a computer answers a little later, one at a time, taking turns; they stop at the bank price or after MAX bids
	function scheduleBot() {
		clearTimeout(a.bot);
		const n = a.n;
		a.bot = setTimeout(() => {
			if (!a || a.n !== n) return;
			if (a.botBids >= MAX_COMPUTER_BIDS) return;
			const price = win.square[a.index].price;
			const bidder = a.lastBot === 2 ? 3 : 2;
			const amount = a.high === 0 ? 20 : a.high + (a.botBids % 3 === 2 ? 20 : 10);
			if (amount > price || amount > win.player[bidder].money) return;
			a.lastBot = bidder; a.botBids++;
			place(bidder, amount);
		}, 1400 + (a.botBids % 2) * 500);
	}

	setLocalAuction({
		me: 1,
		bid: (amount) => { if (a && amount <= win.player[1].money && place(1, amount)) ctx.bids = (ctx.bids || 0) + 1; },
	});
	win.liveAuction = {
		open: ({ index, n }) => {
			stop();
			ctx.auctionOpened = true;
			localOpen({ index, n });
			a = { n, index, high: 0, bidder: null, botBids: 0, lastBot: 0, end: 0, bot: 0 };
			setTimeout(() => { if (!a || a.n !== n) return; serverOpened(START_MS, n); a.end = setTimeout(() => finish(n), START_MS); scheduleBot(); }, 600);
		},
	};
}
