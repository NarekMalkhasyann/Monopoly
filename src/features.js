import { useEffect, useState } from 'react';
import { api, getToken } from './api.js';

// Site switches that admins can change (Admin > Live). Kept in one place so the menu and the Live games page agree.
// tutorial is null until the server has answered, so the Play page never shows a button that is about to disappear
let features = { liveGames: true, tutorial: null };
const listeners = new Set();
const set = (next) => { features = { ...features, ...next }; listeners.forEach((fn) => fn(features)); };
export const refreshFeatures = () => (getToken() ? api('GET', '/features').then(set).catch(() => {}) : Promise.resolve());
export const setFeatures = set;
export const getFeatures = () => features;

export function useFeatures() {
	const [f, setF] = useState(features);
	useEffect(() => {
		listeners.add(setF);
		refreshFeatures();
		const iv = setInterval(() => { if (!document.hidden) refreshFeatures(); }, 30000); // players see a change within 30 s
		return () => { listeners.delete(setF); clearInterval(iv); };
	}, []);
	return f;
}
