// Konta Google w aplikacji (dane i logowanie trzyma google-shim.js). Identyfikator kalendarza lub listy z dodatkowego konta zaczyna się od 'adres::'.
const K = () => window.KalAccounts || null;
export const accounts = () => K()?.list() || [];
export const multi = () => accounts().length > 1;
export const canAdd = () => !!K();
export const nsOf = (id) => { const s = String(id || ''), k = s.indexOf('::'); return k < 0 ? '' : s.slice(0, k + 2); };
export const rawOf = (id) => String(id || '').slice(nsOf(id).length);
export const accountOf = (id) => { const ns = nsOf(id); return accounts().find((a) => a.ns === ns) || null; };
// dodatkowe konto, które wymaga ponownego logowania: jego zmiany czekają w kolejce, reszta aplikacji działa dalej
export const needsSignIn = (id) => { const a = accountOf(id); return !!a && !a.main && !a.ok; };
export const expired = () => accounts().filter((a) => !a.main && !a.ok);
export const addAccount = () => K().add();
export const signInAccount = (email) => K().signIn(email);
export const removeAccount = (email) => K().remove(email);
// opcje listy wyboru, przy kilku kontach pogrupowane po koncie; h przekazujemy, żeby nie importować ui.js
export function grouped(h, items, idOf, opt) {
  if (!multi()) return items.map(opt);
  return accounts().map((a) => { const own = items.filter((x) => nsOf(idOf(x)) === a.ns); return own.length ? h('optgroup', { label: a.email }, own.map(opt)) : null; }).filter(Boolean);
}
