// The tutorial script: a list of steps, each with English and Armenian text.
//
//   target   CSS selector of the thing to light up (null = a note about the whole screen)
//   text     { en, hy }; {name} placeholders are filled from vars() below
//   onEnter  runs once when the step starts (fix the dice, give a property, ...)
//   until    polled every 200 ms; when it stays true the tutorial moves on. No `until` = a Next button.
//
// The practice game has two players: you (player 1, goes first) and the computer (player 2).
// Dice are scripted with forceDice(a, b): the next roll, yours or the computer's, shows exactly those numbers.

const win = window;
const me = () => win.player[1];

// the engine has finished moving the tokens
const $visible = (sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; };
const idle = () => !win.$ || win.$(':animated').length === 0;

export const LESSONS = [
	{ en: 'Your first turn', hy: 'Քո առաջին հերթը' },
	{ en: 'Buying a property', hy: 'Սեփականության գնում' },
	{ en: 'Rent: you are paid', hy: 'Վարձավճար՝ քեզ են վճարում' },
	{ en: 'Rent: you pay', hy: 'Վարձավճար՝ դու ես վճարում' },
	{ en: 'Building houses', hy: 'Տների կառուցում' },
	{ en: 'Jail', hy: 'Բանտ' },
	{ en: 'Auctions', hy: 'Աճուրդ' },
	{ en: 'Trading', hy: 'Փոխանակում' },
];

// values the texts can use
export function vars(ctx) {
	const sq = (i) => (win.square && win.square[i] ? win.square[i] : {});
	const here = me() ? sq(me().position) : {};
	return {
		prop: here.name || '',
		price: here.pricetext || '',
		cpu: win.player && win.player[2] ? win.player[2].name : 'Computer',
		rent: Math.max(0, me() ? me().money - (ctx.m1 ?? me().money) : 0),
		rent2: Math.max(0, me() ? (ctx.m2 ?? me().money) - me().money : 0),
		sq6: sq(6).name,
		a: sq(1).name,
		b: sq(3).name,
		c: sq(6).name,
		bid: (document.getElementById('highestbid') || {}).textContent || '0',
		bid2: (parseInt((document.getElementById('highestbid') || {}).textContent, 10) || 0) + 10,
		tprop: sq(ctx.tx).name,
		tprice: sq(ctx.tx).price,
		toffer: (sq(ctx.tx).price || 0) + 20,
		winner: sq(ctx.auctionSq).owner && win.player[sq(ctx.auctionSq).owner] ? win.player[sq(ctx.auctionSq).owner].name : '',
	};
}

export const STEPS = [
	// ---- 1. your first turn ----
	{
		lesson: 0, target: '#board',
		title: { en: 'Welcome to Monopoly', hy: 'Բարի գալուստ Monopoly' },
		text: {
			en: 'This is the board: 40 squares in a loop. You play against two computer players. Everyone starts on GO with $1,500.',
			hy: 'Սա խաղատախտակն է՝ 40 վանդակ շրջանագծով։ Դու խաղում ես երկու համակարգչային խաղացողի դեմ։ Բոլորը սկսում են «GO» վանդակից՝ $1,500-ով։',
		},
	},
	{
		lesson: 0, target: '#moneybar',
		title: { en: 'Cash', hy: 'Կանխիկ գումար' },
		text: {
			en: 'Here you see every player\'s cash. The goal: stay in the game until all the other players are bankrupt.',
			hy: 'Այստեղ երևում է բոլոր խաղացողների կանխիկ գումարը։ Նպատակդ է՝ մնալ խաղում, մինչև մյուս բոլոր խաղացողները սնանկանան։',
		},
	},
	{
		lesson: 0, target: '#nextbutton',
		title: { en: 'Roll the dice', hy: 'Նետիր զառերը' },
		onEnter: (a) => a.forceDice(1, 2),
		text: {
			en: 'It is your turn. Press Roll Dice. In this tutorial the dice are fixed, so you land on a property.',
			hy: 'Քո հերթն է։ Սեղմիր «Roll Dice» (նետել զառերը)։ Այս ուսուցման մեջ զառերը ֆիքսված են, ուստի կհայտնվես սեփականության վրա։',
		},
		until: () => me().position === 3 && idle(),
	},

	// ---- 2. buying ----
	{
		lesson: 1, target: '#buyproxy',
		title: { en: 'Buy it', hy: 'Գնիր այն' },
		text: {
			en: 'You landed on {prop}. Nobody owns it yet. Press Buy to pay {price} and make it yours.',
			hy: 'Դու հայտնվեցիր «{prop}» վանդակի վրա։ Այն դեռ ոչ ոք չունի։ Սեղմիր «Buy» (գնել)՝ {price} վճարելու և այն քոնը դարձնելու համար։',
		},
		until: () => win.square[3].owner === 1,
	},
	{
		lesson: 1, target: '#pmoney',
		title: { en: 'Your cash', hy: 'Քո կանխիկը' },
		text: {
			en: 'Your cash went down by the price. Cash pays rent, builds houses and buys more property.',
			hy: 'Կանխիկդ նվազեց գնի չափով։ Կանխիկով վճարում ես վարձավճար, կառուցում տներ և գնում նոր սեփականություն։',
		},
	},
	{
		lesson: 1, target: '#nextbutton',
		title: { en: 'End your turn', hy: 'Ավարտիր հերթդ' },
		onEnter: (a) => { a.forceDice(1, 2); a.forceNext(2, 3); a.ctx.m1 = me().money; },
		text: {
			en: 'Press End turn to pass the turn to the computer.',
			hy: 'Սեղմիր «End turn» (ավարտել հերթը)՝ հերթը համակարգչին փոխանցելու համար։',
		},
		until: () => win.turn === 2,
	},

	// ---- 3. rent: you are paid ----
	{
		lesson: 2, target: '#moneybar',
		title: { en: 'The computer plays', hy: 'Խաղում է համակարգիչը' },
		text: {
			en: 'Now {cpu} rolls. Watch: it will land on YOUR property and has to pay you rent.',
			hy: 'Հիմա զառեր է նետում {cpu}-ը։ Դիտիր․ նա կհայտնվի ՔՈ սեփականության վրա և քեզ վարձավճար կվճարի։',
		},
		until: () => win.turn === 1 && idle(),
	},
	{
		lesson: 2, target: '#pmoney',
		title: { en: 'Rent received', hy: 'Ստացված վարձավճար' },
		text: {
			en: 'You received ${rent} rent. Whenever someone lands on your property, they pay you.',
			hy: 'Դու ստացար ${rent} վարձավճար։ Երբ որևէ մեկը հայտնվում է քո սեփականության վրա, նա քեզ է վճարում։',
		},
	},

	// ---- 4. rent: you pay ----
	{
		lesson: 3, target: '#nextbutton',
		title: { en: 'Roll again', hy: 'Նորից նետիր' },
		onEnter: (a) => { a.give(6, 2); a.forceDice(1, 2); a.ctx.m2 = me().money; },
		text: {
			en: 'Your turn again. The computer owns {sq6}. Roll: if you land there, you pay rent.',
			hy: 'Նորից քո հերթն է։ «{sq6}»-ը պատկանում է համակարգչին։ Նետիր զառերը․ եթե այնտեղ հայտնվես, վարձավճար կվճարես։',
		},
		until: () => me().position === 6 && idle(),
	},
	{
		lesson: 3, target: '#pmoney',
		title: { en: 'Rent paid', hy: 'Վճարված վարձավճար' },
		text: {
			en: 'You paid ${rent2} rent to the computer. Rent is higher when an owner has the whole colour set or buildings.',
			hy: 'Դու համակարգչին վճարեցիր ${rent2} վարձավճար։ Վարձավճարն ավելի բարձր է, երբ սեփականատերն ունի նույն գույնի բոլոր սեփականությունները կամ կառույցներ։',
		},
	},

	// ---- 5. houses ----
	{
		lesson: 4, target: '#board',
		title: { en: 'A full colour set', hy: 'Գույնի ամբողջ խումբ' },
		onEnter: (a) => { a.give(1, 1); a.give(6, 1); },
		text: {
			en: 'Now you own all three properties of one colour: {a}, {b} and {c}. With a full colour set you may build houses.',
			hy: 'Այժմ քեզ պատկանում են նույն գույնի երեք սեփականությունները՝ «{a}», «{b}» և «{c}»։ Երբ ունես նույն գույնի բոլոր սեփականությունները, կարող ես տներ կառուցել։',
		},
	},
	{
		lesson: 4, target: '#manage-menu-item',
		title: { en: 'Open Manage', hy: 'Բացիր Manage-ը' },
		text: {
			en: 'Open the Manage tab. This is where you build, sell and mortgage.',
			hy: 'Բացիր «Manage» (կառավարել) բաժինը։ Այստեղ կառուցում, վաճառում և գրավ ես դնում։',
		},
		until: () => { const m = document.getElementById('manage'); return !!m && getComputedStyle(m).display !== 'none'; },
	},
	{
		lesson: 4, target: '#owned .mg-row[data-sq="1"] [data-act=buy]',
		title: { en: 'Build a house', hy: 'Կառուցիր տուն' },
		text: {
			en: 'Press the + button next to {a} to build a house on it. The rent on that square goes up.',
			hy: 'Սեղմիր «{a}»-ի կողքի «+» կոճակը՝ տուն կառուցելու համար։ Այդ վանդակի վարձավճարը կմեծանա։',
		},
		until: () => win.square[1].house > 0,
	},
	{
		lesson: 4, target: '#manage',
		title: { en: 'The building rules', hy: 'Կառուցման կանոնները' },
		text: {
			en: 'Houses are built evenly across the set. After 4 houses you can build a hotel. Close the window with the ✕ button when you are ready.',
			hy: 'Տները կառուցվում են հավասարաչափ՝ ամբողջ խմբում։ 4 տնից հետո կարելի է հյուրանոց կառուցել։ Պատրաստ լինելիս փակիր պատուհանը «✕» կոճակով։',
		},
		until: () => { const m = document.getElementById('manage'); return !m || getComputedStyle(m).display === 'none'; },
	},

	// ---- 6. jail ----
	{
		lesson: 5, target: '#nextbutton',
		title: { en: 'End your turn', hy: 'Ավարտիր հերթդ' },
		onEnter: (a) => { a.forceDice(1, 2); a.forceNext(2, 3); },
		text: {
			en: 'Press End turn. The computer plays, then it is your turn again.',
			hy: 'Սեղմիր «End turn»։ Համակարգիչը կխաղա, հետո նորից քո հերթն է։',
		},
		until: () => win.turn === 2,
	},
	{
		lesson: 5, target: '#moneybar',
		title: { en: 'The computer plays', hy: 'Խաղում է համակարգիչը' },
		text: { en: 'Wait for the computer to finish its turn. Its moves show on the board.', hy: 'Սպասիր, մինչև համակարգիչն ավարտի իր հերթը։ Նրա քայլերը երևում են տախտակի վրա։' },
		until: () => win.turn === 1 && idle(),
	},
	{
		lesson: 5, target: '#nextbutton',
		title: { en: 'Roll the dice', hy: 'Նետիր զառերը' },
		onEnter: (a) => { me().position = 28; win.updatePosition(); a.forceDice(1, 1); },
		text: {
			en: 'You are on square 28. Roll: a double (1 and 1) takes you to the Go to Jail square. Press OK on the pop-up.',
			hy: 'Դու 28-րդ վանդակում ես։ Նետիր զառերը․ զույգ (1 և 1) նշանակում է, որ կհայտնվես «Go to Jail» վանդակում։ Երբ հայտնվի ծանուցումը, սեղմիր «OK»։',
		},
		until: () => me().jail === true,
	},
	{
		lesson: 5, target: '#board',
		title: { en: 'You are in jail', hy: 'Դու բանտում ես' },
		text: {
			en: 'In jail you cannot move, but you still collect rent. You get out by rolling a double, paying $50, or using a Get Out of Jail Free card. After 3 turns you must pay.',
			hy: 'Բանտում շարժվել չես կարող, բայց վարձավճար դեռ ստանում ես։ Դուրս գալու համար՝ նետիր զույգ, վճարիր $50 կամ օգտագործիր «Get Out of Jail Free» քարտը։ 3 հերթից հետո պարտավոր ես վճարել։',
		},
	},
	{
		lesson: 5, target: '#nextbutton',
		title: { en: 'End your turn', hy: 'Ավարտիր հերթդ' },
		onEnter: (a) => { me().jail = false; me().jailroll = 0; me().position = 8; win.updatePosition(); a.forceDice(1, 2); a.forceNext(2, 3); },
		text: {
			en: 'Jail lesson done: for the next lesson you are free again. Press End turn.',
			hy: 'Բանտի դասն ավարտվեց․ հաջորդ դասի համար դու նորից ազատ ես։ Սեղմիր «End turn»։',
		},
		until: () => win.turn === 2,
	},
	{
		lesson: 5, target: '#moneybar',
		title: { en: 'The computer plays', hy: 'Խաղում է համակարգիչը' },
		text: { en: 'Wait for the computer. Its moves show on the board.', hy: 'Սպասիր համակարգչին։ Նրա քայլերը երևում են տախտակի վրա։' },
		until: () => win.turn === 1 && idle(),
	},

	// ---- 7. auctions ----
	{
		lesson: 6, target: '#nextbutton',
		title: { en: 'Auctions', hy: 'Աճուրդ' },
		onEnter: (a) => { a.ctx.auctionSq = 11; a.ctx.bids = 0; a.installLocalAuction(a.ctx); a.forceDice(1, 2); },
		text: {
			en: 'When a player lands on a property and does not buy it, it goes to auction: everybody can bid and the highest bid wins. Roll the dice to land on a property nobody owns.',
			hy: 'Երբ խաղացողը հայտնվում է սեփականության վրա և չի գնում այն, սեփականությունը դրվում է աճուրդի՝ բոլորը կարող են գին առաջարկել, և հաղթում է ամենաբարձր առաջարկը։ Նետիր զառերը՝ ոչ ոքի չպատկանող սեփականության վրա հայտնվելու համար։',
		},
		until: () => me().position === 11 && idle(),
	},
	{
		lesson: 6, target: '#nextbutton',
		title: { en: 'Do not buy it', hy: 'Մի գնիր' },
		onEnter: (a) => { a.forceDice(1, 2); a.forceNext(2, 3); },
		text: {
			en: 'You landed on {prop} ({price}). This time do NOT press Buy. Press End turn instead: the property goes to auction.',
			hy: 'Դու հայտնվեցիր «{prop}» վանդակի վրա ({price})։ Այս անգամ «Buy» ՄԻ սեղմիր։ Փոխարենը սեղմիր «End turn»․ սեփականությունը կդրվի աճուրդի։',
		},
		until: () => $visible('#live-auction'),
	},
	{
		lesson: 6, target: '.la-buttons',
		title: { en: 'Everybody bids at once', hy: 'Բոլորը միաժամանակ են առաջարկում' },
		text: {
			en: 'This is the live auction: no turns, anyone can bid at any time. {cpu} and Computer 2 bid too. Press a button to raise the highest bid by +$2, +$10 or +$100. Try it now.',
			hy: 'Սա ուղիղ աճուրդն է՝ հերթեր չկան, ցանկացած պահի կարելի է գին առաջարկել։ {cpu}-ը և Computer 2-ը նույնպես առաջարկում են։ Սեղմիր կոճակներից մեկը՝ ամենաբարձր գինը +$2, +$10 կամ +$100-ով բարձրացնելու համար։ Փորձիր հիմա։',
		},
		until: (ctx) => ctx.bids >= 1,
	},
	{
		lesson: 6, target: '.la-timer',
		title: { en: 'The clock decides', hy: 'Ժամացույցը որոշում է' },
		text: {
			en: 'Every new bid restarts the 5-second clock. When nobody beats the highest bid for 5 seconds, it wins: that player pays the bank and gets the property. Keep bidding to win, or let it run out. The computers stop by themselves after a few bids.',
			hy: 'Ամեն նոր առաջարկ նորից սկսում է 5 վայրկյանանոց ժամացույցը։ Երբ 5 վայրկյան ոչ ոք չի գերազանցում ամենաբարձր գինը, այն հաղթում է՝ այդ խաղացողը վճարում է բանկին և ստանում սեփականությունը։ Շարունակիր առաջարկել՝ հաղթելու համար, կամ թող ժամանակը լրանա։ Համակարգիչները մի քանի առաջարկից հետո ինքնուրույն կանգ են առնում։',
		},
		until: () => !$visible('#live-auction'),
	},
	{
		lesson: 6, target: '#moneybar',
		title: { en: 'Auction finished', hy: 'Աճուրդը ավարտվեց' },
		text: {
			en: '{prop} now belongs to {winner}. If nobody bids, the property stays with the bank and can be bought later.',
			hy: '«{prop}»-ը հիմա պատկանում է՝ {winner}։ Եթե ոչ ոք գին չառաջարկի, սեփականությունը մնում է բանկին և հետո կարելի է գնել։',
		},
	},

	{
		lesson: 6, target: '#moneybar',
		title: { en: 'The computer plays', hy: 'Խաղում է համակարգիչը' },
		text: { en: 'The turn passes to the computer. Wait for it to finish; then the trading lesson starts.', hy: 'Հերթը անցնում է համակարգչին։ Սպասիր, մինչև նա ավարտի․ հետո կսկսվի փոխանակման դասը։' },
		until: () => win.turn === 1 && idle(),
	},

	// ---- 8. trading ----
	{
		lesson: 7, target: '#board',
		title: { en: 'Trading', hy: 'Փոխանակում' },
		onEnter: (a) => {
			let tx = -1;
			for (let i = 0; i < 40; i++) if (win.square[i].owner === 2 && win.square[i].price > 0) { tx = i; break; }
			if (tx < 0) { tx = 13; a.give(tx, 2); }
			a.ctx.tx = tx;
			a.scriptTrade();
		},
		text: {
			en: 'Players can trade property and cash with each other. {cpu} owns {tprop} (${tprice}). You will buy it from them.',
			hy: 'Խաղացողները կարող են սեփականություն և գումար փոխանակել։ «{tprop}»-ը (${tprice}) պատկանում է {cpu}-ին։ Դու այն կգնես նրանից։',
		},
	},
	{
		lesson: 7, target: '#trade-menu-item',
		title: { en: 'Open Trade', hy: 'Բացիր Trade-ը' },
		text: { en: 'Open the Trade tab.', hy: 'Բացիր «Trade» (փոխանակում) բաժինը։' },
		until: () => $visible('#trade'),
	},
	{
		lesson: 7, target: '#trade-rightp-property',
		title: { en: 'Choose what you want', hy: 'Ընտրիր, թե ինչ ես ուզում' },
		text: {
			en: 'This column is what the computer gives. Tick {tprop}.',
			hy: 'Այս սյունակում այն է, ինչ տալիս է համակարգիչը։ Նշիր «{tprop}»-ը։',
		},
		until: (ctx) => { const c = document.getElementById('traderightcheckbox' + ctx.tx); return !!c && c.checked; },
	},
	{
		lesson: 7, target: '#trade-leftp-money',
		title: { en: 'Offer cash', hy: 'Առաջարկիր գումար' },
		text: {
			en: 'Your column is what you give. Type ${toffer} in your Cash field: a little more than the price, so the computer agrees.',
			hy: 'Քո սյունակում այն է, ինչ դու ես տալիս։ «Cash» դաշտում գրիր ${toffer}՝ գնից մի փոքր ավելի, որպեսզի համակարգիչը համաձայնի։',
		},
		until: (ctx) => (parseInt((document.getElementById('trade-leftp-money') || {}).value, 10) || 0) >= (win.square[ctx.tx].price || 0) + 1,
	},
	{
		lesson: 7, target: '#proposetradebutton',
		title: { en: 'Propose the trade', hy: 'Առաջարկիր փոխանակումը' },
		text: {
			en: 'Press Propose trade. The computer decides: it can accept, decline or make a counter-offer.',
			hy: 'Սեղմիր «Propose trade»։ Համակարգիչը որոշում է՝ կարող է ընդունել, մերժել կամ հակաառաջարկ անել։',
		},
		until: (ctx) => win.square[ctx.tx].owner === 1,
	},
	{
		lesson: 7, target: '#pmoney',
		title: { en: 'Trade done', hy: 'Փոխանակումը կայացավ' },
		text: {
			en: '{tprop} is yours now. A trade only happens when both sides agree. You can also trade properties for properties, and answer offers from other players.',
			hy: '«{tprop}»-ը հիմա քոնն է։ Փոխանակումը կայանում է միայն երբ երկու կողմերը համաձայն են։ Կարելի է նաև սեփականությունը սեփականության հետ փոխանակել և պատասխանել այլ խաղացողների առաջարկներին։',
		},
	},
	{
		lesson: 7, target: null, last: true,
		title: { en: 'Well done!', hy: 'Շնորհավոր։' },
		text: {
			en: 'You know the basics: rolling, buying, rent, houses, jail, auctions and trading. More lessons (mortgages, cards, bankruptcy) are coming soon.',
			hy: 'Դու գիտես հիմունքները՝ զառերի նետում, գնում, վարձավճար, տներ, բանտ, աճուրդ և փոխանակում։ Շուտով կավելանան նոր դասեր՝ գրավ, քարտեր և սնանկացում։',
		},
	},
];
