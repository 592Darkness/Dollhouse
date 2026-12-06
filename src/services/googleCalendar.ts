import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CalendarEvent } from '../types/doll';

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Security rule: keep OAuth access token strictly in memory (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export function getCalendarAccessToken(): string | null {
  return cachedAccessToken;
}

export function subscribeCalendarAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
    }
    cb(user);
  });
}

export async function signInGoogleCalendar(): Promise<{ user: User; token: string | null }> {
  const provider = new GoogleAuthProvider();
  provider.addScope(CALENDAR_SCOPE);
  provider.setCustomParameters({ prompt: 'consent' });
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedAccessToken = credential?.accessToken ?? null;
  return { user: result.user, token: cachedAccessToken };
}

export async function signOutGoogleCalendar(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export async function fetchGoogleCalendarEvents(dollId: string): Promise<CalendarEvent[]> {
  let token = cachedAccessToken;
  if (!token) {
    const res = await signInGoogleCalendar();
    token = res.token;
  }
  if (!token) {
    throw new Error('Google Calendar access token unavailable. Please sign in again.');
  }

  const timeMin = new Date(Date.now() - 3600000).toISOString();
  const timeMax = new Date(Date.now() + 14 * 86400000).toISOString();
  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '15',
  });

  const resp = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (resp.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Calendar session expired. Click Sign in to reconnect.');
  }
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Calendar sync error (${resp.status}): ${errText.slice(0, 120)}`);
  }

  const data = (await resp.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      description?: string;
      start?: { dateTime?: string; date?: string };
    }>;
  };

  return (data.items || [])
    .filter((item) => item.start?.dateTime || item.start?.date)
    .map((item) => ({
      id: `gcal-${item.id}`,
      dollId,
      title: item.summary || 'Busy Block',
      dateTimeISO: item.start?.dateTime || new Date(`${item.start?.date}T09:00:00`).toISOString(),
      notes: item.description ? item.description.slice(0, 140) : 'Synced from Google Calendar',
      source: 'google' as const,
      googleEventId: item.id,
    }));
}

export async function createGoogleCalendarEvent(params: {
  title: string;
  dateTimeISO: string;
  notes: string;
}): Promise<{ id: string }> {
  let token = cachedAccessToken;
  if (!token) {
    const res = await signInGoogleCalendar();
    token = res.token;
  }
  if (!token) {
    throw new Error('Google Calendar access token unavailable.');
  }

  const startMs = new Date(params.dateTimeISO).getTime();
  const endISO = new Date((Number.isNaN(startMs) ? Date.now() : startMs) + 30 * 60000).toISOString();

  const resp = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: params.title,
      description: params.notes,
      start: { dateTime: new Date(params.dateTimeISO).toISOString() },
      end: { dateTime: endISO },
    }),
  });

  if (resp.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Calendar session expired. Please reconnect.');
  }
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Failed to create event (${resp.status}): ${errText.slice(0, 120)}`);
  }
  const created = (await resp.json()) as { id: string };
  return { id: created.id };
}

export async function deleteGoogleCalendarEvent(googleEventId: string): Promise<void> {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('Sign in with Google Calendar first to remove synced events.');
  }
  const resp = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(googleEventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!resp.ok && resp.status !== 404 && resp.status !== 410) {
    throw new Error(`Failed to remove Google Calendar event (${resp.status}).`);
  }
}

