// App-only strings, one file per area in ./strings (key: [English, Arabic]).
// Portal wording (src/portal/lib/i18n.ts) is reused for everything the website already says.
import base from './strings/base';
import auth from './strings/auth';
import app from './strings/app';
import mailStrings from './strings/mail';
import home from './strings/home';
import merchants from './strings/merchants';
import chat from './strings/chat';
import profile from './strings/profile';
import team from './strings/team';

const all: Record<string, [string, string]> = { ...base, ...auth, ...mailStrings, ...home, ...merchants, ...chat, ...profile, ...team, ...app };
export const appEn: Record<string, string> = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v[0]]));
export const appAr: Record<string, string> = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v[1]]));
