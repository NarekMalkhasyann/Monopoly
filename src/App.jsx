import { useEffect, useState } from 'react';
import Popups from './components/Popups.jsx';
import Deed from './components/Deed.jsx';
import Board from './components/Board.jsx';
import BoardTokens from './components/BoardTokens.jsx';
import MoneyBar from './components/MoneyBar.jsx';
import Setup from './components/Setup.jsx';
import ControlPanel from './components/ControlPanel.jsx';
import TradePanel from './components/TradePanel.jsx';
import LiveAuction from './components/LiveAuction.jsx';
import Dice3D from './components/Dice3D.jsx';
import TurnTimer from './components/TurnTimer.jsx';
import useFitBoard from './hooks/useFitBoard.js';
import AuthScreen from './portal/AuthScreen.jsx';
import Shell from './portal/Shell.jsx';
import Home from './portal/Home.jsx';
import History from './portal/History.jsx';
import Admin from './portal/Admin.jsx';
import LiveGames from './portal/LiveGames.jsx';
import GameBar from './portal/GameBar.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import GamePage from './portal/GamePage.jsx';
import ReplayPage from './portal/ReplayPage.jsx';
import ReplayBar from './portal/ReplayBar.jsx';
import RecapOverlay from './portal/RecapOverlay.jsx';
import JoinPage from './portal/JoinPage.jsx';
import NotFound from './portal/NotFound.jsx';
import { api, getToken, setToken } from './api.js';
import { getRunningKey } from './session.js';
import Tutorial from './tutorial/Tutorial.jsx';
import { useLocation, matchRoute, navigate, gameKey } from './router.jsx';
import './portal/portal.css';

const TITLES = { tutorial: 'Tutorial', home: 'Play', history: 'History', live: 'Live games', historyDetail: 'History', historyReplay: 'History', replay: 'Replay', admin: 'Admin', adminUsers: 'Admin', adminUser: 'Admin', adminGames: 'Admin', adminLive: 'Admin', adminRequests: 'Admin', join: 'Join a game', notfound: 'Not found' };

// Every page has its own address (see router.jsx):
//   /login  /register  /play  /play/local  /play/:id  /join/:code  /history  /history/:id
//
// The game markup is always mounted: the engine (public/engine/monopoly.js) wires up
// its elements by id when the page loads, so it cannot be created later. It is simply
// hidden while a portal page is showing.
//
// The board sits in #stage > #stage-inner so useFitBoard can shrink it on small
// screens. The control panel and money bar stay outside, at normal size: on wide
// screens they overlay / sit beside the board (see styles.css), on narrow screens
// they stack below it (Roll Dice first, then the players).
export default function App() {
	useFitBoard();

	const location = useLocation();
	const route = matchRoute(location);
	const [user, setUser] = useState(getToken() ? undefined : null); // undefined = checking the saved login
	const [gameLive, setGameLive] = useState(false); // /play/:id is showing the board

	useEffect(() => {
		if (user !== undefined) return;
		api('GET', '/me').then((r) => setUser(r.user)).catch(() => { setToken(null); setUser(null); });
	}, [user]);

	// Redirects: / -> /play, signed out -> /login, signed in on /login -> where you were going.
	useEffect(() => {
		if (user === undefined) return;
		const isAuthPage = route.name === 'login' || route.name === 'register';
		if (route.name === 'root') navigate(user ? '/play' : '/login', { replace: true });
		else if (!user && !isAuthPage) navigate(`/login?next=${encodeURIComponent(location)}`, { replace: true });
		else if (user && isAuthPage) {
			const next = route.search.get('next');
			navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : '/play', { replace: true });
		}
	}, [user, location]);

	// One page load can play one game (the engine keeps its state in page-wide variables):
	// moving to another game, or away from this one, reloads the page on the new address.
	useEffect(() => {
		const running = getRunningKey();
		if (running && gameKey(location) !== running) window.location.reload();
	}, [location]);

	useEffect(() => {
		document.title = `${TITLES[route.name] || (route.name === 'login' ? 'Sign in' : route.name === 'register' ? 'Create account' : 'Game')} · ACT Monopoly`;
	}, [route.name]);

	// The game already running on this page (e.g. a new local game just got its number: /play/local -> /play/12)
	const running = getRunningKey();
	const rkey = gameKey(location); // the game this address belongs to (a room code is compared in capitals)
	const showGame = !!user && (route.name === 'local' && user.role !== 'not-approved' || route.name === 'tutorial' && user.role !== 'not-approved' || ((route.name === 'game' || route.name === 'watch' || route.name === 'replay') && (gameLive || running === rkey)));
	useEffect(() => { document.body.classList.toggle('in-game', showGame); }, [showGame]); // the board keeps its lighter grey; the portal pages are darker

	// An online game is about to start on this page: until it does, the side panel must not show its placeholder names and $1500s.
	const onlineBooting = showGame && (route.name === 'game' || route.name === 'watch' || route.name === 'replay') && running !== rkey;
	useEffect(() => { document.body.classList.toggle('online-route', onlineBooting); }, [onlineBooting]);

	let page = null;
	if (user === undefined) {
		page = <div className="boot">Loading…</div>;
	} else if (user === null) {
		if (route.name === 'login' || route.name === 'register') {
			page = <AuthScreen mode={route.name} onLogin={(u) => setUser(u)} />;
		}
	} else if (route.name === 'local' && user.role === 'not-approved') {
		page = <Shell user={user} screen="home" title="Play"><Home user={user} blocked /></Shell>;
	} else if (route.name === 'game' || route.name === 'watch') {
		if (running !== rkey) page = <GamePage id={route.params.id} user={user} live={gameLive} onLive={setGameLive} spectate={route.name === 'watch'} />;
	} else if (route.name === 'replay') {
		if (running !== rkey) page = <ReplayPage id={route.params.id} user={user} live={gameLive} onLive={setGameLive} search={route.search} />;
	} else if (route.name === 'join') {
		page = <JoinPage code={route.params.code} user={user} />;
	} else if (['home', 'live', 'history', 'historyDetail', 'historyReplay', 'admin', 'adminUsers', 'adminUser', 'adminGames', 'adminLive', 'adminRequests', 'notfound'].includes(route.name)) {
		const isAdmin = route.name.startsWith('admin');
		page = (
			<Shell user={user} screen={route.name === 'home' ? 'home' : route.name === 'live' ? 'live' : route.name === 'notfound' ? '' : isAdmin ? 'admin' : 'history'} title={TITLES[route.name]}>
				{route.name === 'home' && <Home user={user} />}
				{route.name === 'live' && <LiveGames user={user} />}
				{(route.name === 'history' || route.name === 'historyDetail' || route.name === 'historyReplay') && <History detailId={route.params.id} replay={route.name === 'historyReplay'} />}
				{isAdmin && <Admin view={route.name} id={route.params.id} user={user} />}
				{route.name === 'notfound' && <NotFound />}
			</Shell>
		);
	}

	return (
		<>
			<div id="game-root" style={showGame ? undefined : { display: 'none' }}>
				<Popups />
				<Deed />
				<div id="game-layout">
					<div id="stage">
						<div id="stage-inner">
							<Board />
							<BoardTokens />
						</div>
					</div>
					<ControlPanel />
					<MoneyBar />
				</div>
				<Setup />
				<TradePanel />
				<LiveAuction />
				<Dice3D active={showGame} />
				{showGame && route.name !== 'tutorial' && <TurnTimer />}
				{showGame && route.name === 'tutorial' && <Tutorial isAdmin={user.role === 'admin'} />}
				{showGame && (route.name === 'replay' ? <ReplayBar id={route.params.id} /> : <GameBar />)}
				{showGame && route.name !== 'replay' && <RecapOverlay spectating={route.name === 'watch'} />}
			</div>
			{page}
			<LoadingScreen />
		</>
	);
}
