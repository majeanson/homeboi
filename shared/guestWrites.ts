/**
 * The only writes a guest link may send: the two slots of « La boîte aux lettres » (a
 * message, or their own details), each a submit + its staged media.
 *
 * One copy for both sides. The client's read-only backstop (src/lib/api.ts) lets these
 * reach the network; the server's allowlist (functions/_lib/guestScope.ts) opens them to a
 * 'postbox' link and to no other kind. They were two lists until 2026-12-23, and the
 * client's lacked the message pair: every relative's message was refused on their phone.
 */
export const GUEST_WRITE_PATHS: ReadonlySet<string> = new Set([
  'guest/postbox-submit',
  'guest/postbox-media',
  'guest/intake-submit',
  'guest/intake-media',
])
