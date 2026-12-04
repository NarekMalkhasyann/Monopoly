import { useEffect, useRef, useState } from 'react';
import { navigate } from '../router.jsx';
import { refreshFeatures, getFeatures } from '../features.js';
import { setTutorialMode, setRunningKey } from '../session.js';
import { startPractice, forceDice, forceNext, give, scriptTrade } from './engine.js';
import { installLocalAuction } from './auction.js';
import { STEPS, LESSONS, vars } from './lessons.js';
import './tutorial.css';

const LANG_KEY = 'tutorialLang', DONE_KEY = 'tutorialDone';
const read = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: just not remembered */ } };
export const tutorialDone = () => read(DONE_KEY, '') === '1';

const UI = {
	en: { next: 'Next', skip: 'Skip tutorial', finish: 'Finish', lesson: 'Lesson', doIt: 'Try it on the board' },
	hy: { next: 'Հաջորդը', skip: 'Բաց թողնել', finish: 'Ավարտել', lesson: 'Դաս', doIt: 'Փորձիր տախտակի վրա' },
};

// The lessons card + a spotlight on the part of the screen the current step is about.
// The practice game itself is the normal engine (2 players, you against the computer); nothing is saved.
export default function Tutorial({ isAdmin = false }) {
	const [lang, setLang] = useState(read(LANG_KEY, 'en') === 'hy' ? 'hy' : 'en');
	const [i, setI] = useState(0);
	const [rect, setRect] = useState(null);
	const [, tick] = useState(0);
	const cardRef = useRef(null);
	const [spot, setSpot] = useState('bl'); // where the card sits: bottom/top, left/right
	const ctx = useRef({});
	const ready = useRef(false);
	const step = STEPS[i];
	const t = UI[lang];

	// start the practice game once (unless an admin switched the tutorial off for players)
	useEffect(() => {
		let gone = false;
		refreshFeatures().then(() => {
			if (gone) return;
			if (!getFeatures().tutorial && !isAdmin) { navigate('/play'); return; }
			begin();
		});
		return () => { gone = true; document.body.classList.remove('tutorial'); };
	}, []);
	function begin() {
		setTutorialMode(true);
		setRunningKey('tutorial'); // leaving this page reloads it, which gives the next game a clean engine
		startPractice();
		ready.current = true;
		tick((n) => n + 1);
		document.body.classList.add('tutorial');
	}

	// what a step needs when it starts
	useEffect(() => {
		if (!ready.current) return;
		if (step.onEnter) step.onEnter({ forceDice, forceNext, give, scriptTrade, installLocalAuction, ctx: ctx.current });
	}, [i, ready.current]);

	// follow the target, and move on when the step's goal is reached
	useEffect(() => {
		let ok = 0;
		const look = () => {
			const el = step.target ? document.querySelector(step.target) : null;
			const r = el ? el.getBoundingClientRect() : null;
			setRect(r && r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null);
		};
		look();
		const id = setInterval(() => {
			look();
			tick((n) => n + 1);
			if (step.until && ready.current) {
				let done = false;
				try { done = !!step.until(ctx.current); } catch { done = false; }
				ok = done ? ok + 1 : 0;
				if (ok >= 3 && i < STEPS.length - 1) { ok = 0; setI((n) => n + 1); }
			}
		}, 200);
		return () => clearInterval(id);
	}, [i]);

	// keep the card off the thing it points at: try the four corners, take the first that does not cover the target
	useEffect(() => {
		const c = cardRef.current;
		if (!c || !rect) return;
		const w = c.offsetWidth, h = c.offsetHeight, W = window.innerWidth, H = window.innerHeight, m = 16, top = 70, bot = 64;
		const box = { bl: [m, H - bot - h], br: [W - w - m, H - bot - h], tl: [m, top], tr: [W - w - m, top] };
		const hit = ([x, y]) => x < rect.x + rect.w + 8 && x + w > rect.x - 8 && y < rect.y + rect.h + 8 && y + h > rect.y - 8;
		const best = ['bl', 'br', 'tl', 'tr'].find((k) => !hit(box[k])) || spot;
		if (best !== spot) setSpot(best);
	});

	const pickLang = (l) => { setLang(l); write(LANG_KEY, l); };
	const leave = (done) => { if (done) write(DONE_KEY, '1'); navigate('/play'); };
	const text = (step.text[lang] || '').replace(/\{(\w+)\}/g, (_, k) => { const v = vars(ctx.current)[k]; return v === undefined ? '' : v; });
	const lesson = LESSONS[step.lesson];
	const manual = !step.until;
	const pad = 6;

	return (
		<div className="tut" lang={lang}>
			{/* the rest of the screen is blocked, only the lit-up part can be clicked */}
			{rect && !manual ? (
				<>
					<div className="tut-block" style={{ left: 0, top: 0, right: 0, height: Math.max(0, rect.y - pad) }} />
					<div className="tut-block" style={{ left: 0, top: rect.y + rect.h + pad, right: 0, bottom: 0 }} />
					<div className="tut-block" style={{ left: 0, top: rect.y - pad, width: Math.max(0, rect.x - pad), height: rect.h + pad * 2 }} />
					<div className="tut-block" style={{ left: rect.x + rect.w + pad, top: rect.y - pad, right: 0, height: rect.h + pad * 2 }} />
				</>
			) : (
				<div className="tut-block" style={{ inset: 0 }} />
			)}
			{rect && <div className="tut-ring" style={{ left: rect.x - pad, top: rect.y - pad, width: rect.w + pad * 2, height: rect.h + pad * 2 }} />}

			<aside className={`tut-card tut-${spot}`} ref={cardRef} role="dialog" aria-label="Tutorial">
				<div className="tut-top">
					<span className="tut-lesson">{t.lesson} {step.lesson + 1}/{LESSONS.length} · {lesson[lang]}</span>
					<span className="tut-lang" role="group" aria-label="Language">
						<button type="button" className={lang === 'en' ? 'on' : ''} aria-pressed={lang === 'en'} onClick={() => pickLang('en')}>EN</button>
						<button type="button" className={lang === 'hy' ? 'on' : ''} aria-pressed={lang === 'hy'} onClick={() => pickLang('hy')}>ՀԱՅ</button>
					</span>
				</div>
				<h3>{step.title[lang]}</h3>
				<p>{text}</p>
				<div className="tut-actions">
					<button type="button" className="tut-skip" onClick={() => leave(false)}>{t.skip}</button>
					{step.last
						? <button type="button" className="tut-next" onClick={() => leave(true)}>{t.finish}</button>
						: manual
							? <button type="button" className="tut-next" onClick={() => setI((n) => n + 1)}>{t.next}</button>
							: <span className="tut-hint">{t.doIt}</span>}
				</div>
			</aside>
		</div>
	);
}
