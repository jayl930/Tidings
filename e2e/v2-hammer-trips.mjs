// The user in a hurry (e2e/v2-hammer.mjs) with mail archived and brought back while an email is up, and the next key right
// behind it or in the middle of what Gmail is sent to do then (e2e/lib/trips.mjs): a short run of one seed, for GitHub.
// More of it: HAMMER="<seed>,<keys>,split,trips[,reload][,paged][,late][,slow]" node e2e/v2-hammer.mjs <extension dir>
process.env.HAMMER ??= '2,45,split,trips';
await import('./v2-hammer.mjs');
