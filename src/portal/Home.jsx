import { useEffect, useState } from 'react';
import { api, peek } from '../api.js';
import { createRoom, useOnline, clearKicked } from '../online.js';
import { navigate } from '../router.jsx';
import { fmtDate, gameRef } from './format.js';
import PlayerDots from './PlayerDots.jsx';
import { NoAccess, Padlock } from './NoAccess.jsx';
import { useFeatures } from '../features.js';
import { tutorialDone } from '../tutorial/Tutorial.jsx';

export default function Home({ user, blocked = false }) {
	const locked = user.role === 'not-approved';
	const features = useFeatures();
	const [noAccess, setNoAccess] = useState(blocked);
	const A = peek('/games?status=active&limit=3'), F = peek('/games?status=finished&limit=1'); // seen before: show at once
	const [active, setActive] = useState(A ? A.games : null);
	const [counts, setCounts] = useState(A && F ? { active: A.total, finished: F.total } : { active: 0, finished: 0 });
	const [error, setError] = useState('');
	const [code, setCode] = useState('');
	const [busy, setBusy] = useState(false);
	const { kicked } = useOnline();

	useEffect(() => {
		Promise.all([
			api('GET', '/games?status=active&limit=3'),
			api('GET', '/games?status=finished&limit=1'),
		]).then(([a, f]) => {
			setActive(a.games);
			setCounts({ active: a.total, finished: f.total });
		}).catch((e) => setError(e.message));
	}, []);

	const create = async () => {
		if (locked) return setNoAccess(true);
		setBusy(true);
		setError('');
		try {
			const room = await createRoom();
			navigate(`/play/${gameRef(room)}`);
		} catch (e) {
			setError(e.message);
			setBusy(false);
		}
	};
	const join = (e) => {
		e.preventDefault();
		const c = code.trim();
		if (locked) return setNoAccess(true);
		if (c) navigate(`/join/${encodeURIComponent(c.toUpperCase())}`);
	};

	return (
		<>
			<section className="stats">
				<div className="stat-card"><h3>In progress</h3><p className="num">{counts.active}</p></div>
				<div className="stat-card"><h3>Finished</h3><p className="num">{counts.finished}</p></div>
				<div className="stat-card"><h3>Total games</h3><p className="num">{counts.active + counts.finished}</p></div>
			</section>

			<h2 className="h2-sm">Start a game</h2>
			{kicked && <p className="notice-kicked" role="alert">{kicked} <button className="link-btn" onClick={clearKicked}>Dismiss</button></p>}
			{error && <p className="auth-error" role="alert">{error}</p>}
			<section className="mode-grid">
				<div className="card">
					<h3>On this device</h3>
					<p className="muted">2 to 8 players share one screen. Mix humans and computer players.</p>
					<button className={`btn-primary${locked ? ' btn-locked' : ''}`} onClick={() => (locked ? setNoAccess(true) : navigate('/play/local'))}>{locked && <Padlock />}New local game</button>
				</div>
				<div className="card">
					<h3>Online</h3>
					<p className="muted">Each player joins from their own device with a room code.</p>
					<button className={`btn-primary${locked ? ' btn-locked' : ''}`} disabled={busy} onClick={create}>{locked && <Padlock />}{busy ? 'Creating…' : 'Create/Join room'}</button>
					<form className="join-form" onSubmit={join}>
						<input
							className="code-input"
							type="text"
							placeholder="Room code"
							aria-label="Room code"
							value={code}
							maxLength={10}
							autoCapitalize="characters"
							autoComplete="off"
							spellCheck={false}
							onChange={(e) => setCode(e.target.value)}
						/>
						<button className="btn-ghost" type="submit" disabled={!code.trim()}>{locked && <Padlock />}Join</button>
					</form>
				</div>
			</section>

			{!locked && features.tutorial !== null && (features.tutorial || user.role === 'admin') && (
				<section className="card tut-promo">
					<h3>{tutorialDone() ? 'How to play' : 'New to Monopoly?'}</h3>
					<p className="muted">A 5-minute practice game against the computer teaches rolling, buying, rent, houses and jail. Nothing is saved. Available in English and Armenian.</p>
					<button className="btn-primary" onClick={() => navigate('/play/tutorial')}>{tutorialDone() ? 'Replay tutorial' : 'Start tutorial'}</button>
				</section>
			)}

			<h2 className="h2-sm">Continue playing</h2>
			{active && active.length === 0 && <p className="muted">No unfinished games.</p>}
			<div className="rows">
				{(active || []).map((g) => (
					<div className="row" key={g.id}>
						<div className="row-main">
							<div className="row-tags"><span className="tag">{g.mode === 'local' ? 'This device' : `Online · ${g.room_code}`}</span></div>
							<PlayerDots players={g.players} />
							<span className="meta">Turn {g.turn_count} · {fmtDate(g.updated_at)}</span>
						</div>
						<button className="btn-primary btn-sm" onClick={() => navigate(`/play/${gameRef(g)}`)}>{g.mode === 'online' ? 'Rejoin' : 'Resume'}</button>
					</div>
				))}
			</div>
			{counts.active > 3 && <button className="btn-ghost" onClick={() => navigate('/history')}>See all games →</button>}
			{noAccess && <NoAccess onClose={() => { setNoAccess(false); if (blocked) navigate('/play'); }} />}
		</>
	);
}
