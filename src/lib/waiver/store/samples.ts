import "server-only";
import { createHash } from "node:crypto";
import { WAIVER_SINCE, WAIVER_VERSION } from "../wording";
import type { Sql } from "./db";
import { saveWording } from "./wordings";

/** Made-up people and events, so the preview has something to find. This repo is public: no real event or person goes in here. */
const NEWEST = { at: WAIVER_SINCE, version: WAIVER_VERSION };
/** Written out on purpose, so these stay on an older version whatever the wording does next. */
const OLDER = { at: "2026-12-24T06:50:00Z", version: "2027 Shortest Version 1, Dec 23, 2026" };

const EVENTS = [
  { code: "sample-party", name: "Sample Birthday Party", from: "2026-12-23", to: "2026-12-23" },
  { code: "sample-con", name: "Sample Con", from: "2026-12-24", to: "2027-01-31" },
];

type Sample = { key: string; event: string; first: string; last: string; mobile: string; plays: boolean; kids?: [string, string, string][]; at: string; version: string; cameBack?: boolean };
const PEOPLE: Sample[] = [
  { key: "sam", event: "sample-con", first: "Sam", last: "Parker", mobile: "+16025550123", plays: true, ...NEWEST },
  { key: "dana", event: "sample-con", first: "Dana", last: "Lopez", mobile: "+16025550145", plays: true, kids: [["Eli", "Lopez", "2015-04-09"], ["Mia", "Lopez", "2017-10-02"]], ...NEWEST },
  { key: "pat", event: "sample-con", first: "Pat", last: "Lopez", mobile: "+16025550145", plays: true, ...NEWEST },
  { key: "jordan", event: "sample-party", first: "Jordan", last: "Tate", mobile: "+16025550164", plays: false, kids: [["Ava", "Tate", "2014-02-20"], ["Ben", "Tate", "2016-07-11"]], ...NEWEST, cameBack: true },
  { key: "taylor", event: "sample-party", first: "Taylor", last: "Reed", mobile: "+16025550178", plays: true, kids: [["Finn", "Reed", "2015-05-30"]], ...OLDER },
  { key: "robin", event: "sample-con", first: "Robin", last: "Moss", mobile: "+16025550192", plays: true, kids: [["Drew", "Moss", "2008-12-24"], ["Max", "Moss", "2014-08-19"]], ...NEWEST },
  { key: "lee", event: "sample-party", first: "Lee", last: "Marsh", mobile: "+16025550136", plays: true, kids: [["Kai", "Marsh", "2008-12-24"], ["Ivy", "Marsh", "2016-03-03"]], ...OLDER },
];

/** An event with more than one thing to play. It ends a day before Sample Con, so a link with no event in it still opens Sample Con. The sizes are made up. */
const SEVERAL = { code: "sample-fest", name: "Sample Festival", from: "2026-12-24", to: "2027-01-30", activations: [["laser", 20], ["vr", 4], ["nerf", 20]] as const };

/** An event that hasn't opened yet, for seeing what its queue link says before the first day. */
const LATER = { code: "sample-fair", name: "Sample Fair", from: "2027-02-05", to: "2027-02-07" };

/** What some of them go by, by their place on the waiver. Added on its own, so a preview that already has the people gets these too. */
const HANDLES: [string, number, string][] = [["dana", 0, "Nightfox"], ["dana", 1, "Pixel Knight"], ["robin", 2, "Zap"]];

/** The same id every time, so running this twice never makes a second copy. */
function sampleId(key: string): string {
  const h = createHash("sha256").update(`sample waiver ${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function seedSamples(s: Sql) {
  await seedPeople(s);
  if (await firstTime(s, "sample handles"))
    for (const [key, person, handle] of HANDLES)
      await s`insert into waivers.handles (waiver_id, person, handle) select id, ${person}, ${handle} from waivers.signed where id = ${sampleId(key)} on conflict do nothing`;
  if (await firstTime(s, "sample activations")) {
    const { code, name, from, to } = SEVERAL;
    await s`insert into waivers.events (code, name, starts_on, ends_on) values (${code}, ${name}, ${from}, ${to}) on conflict (code) do nothing`;
    for (const [kind, players] of SEVERAL.activations) await s`insert into queue.activations (event_id, kind, players) select id, ${kind}, ${players} from waivers.events where code = ${code} on conflict do nothing`;
  }
  if (await firstTime(s, "sample later")) await s`insert into waivers.events (code, name, starts_on, ends_on) values (${LATER.code}, ${LATER.name}, ${LATER.from}, ${LATER.to}) on conflict (code) do nothing`;
}

async function firstTime(s: Sql, what: string): Promise<boolean> {
  return (await s`insert into waivers.settings (key, value) values (${what}, 'done') on conflict do nothing returning key`).length > 0;
}

async function seedPeople(s: Sql) {
  const [done] = await s`select 1 from waivers.settings where key = 'samples'`;
  if (done) return;
  for (const e of EVENTS) await s`insert into waivers.events (code, name, starts_on, ends_on) values (${e.code}, ${e.name}, ${e.from}, ${e.to}) on conflict (code) do nothing`;
  const events = new Map((await s<{ id: string; code: string }[]>`select id, code from waivers.events`).map((e) => [e.code, e.id]));
  const wordings = new Map([
    [NEWEST.version, await saveWording(s)],
    // The older version's words aren't in the code anymore, and these people are made up, so the sample says so.
    [OLDER.version, await saveWording(s, { version: OLDER.version, body: [{ kind: "p", text: "Sample only. This stands in for an older version of the waiver." }] })],
  ]);
  for (const p of PEOPLE) {
    const id = sampleId(p.key);
    const event = events.get(p.event)!;
    await s`insert into waivers.signed (id, event_id, wording_sha256, first, last, mobile, email, plays, offers, agreed, guardian, device, signed_at)
            values (${id}, ${event}, ${wordings.get(p.version)!}, ${p.first}, ${p.last}, ${p.mobile}, ${`${p.key}@example.com`}, ${p.plays}, false, true, ${Boolean(p.kids)}, 'Sample', ${p.at})
            on conflict (id) do nothing`;
    for (const [i, [first, last, dob]] of (p.kids ?? []).entries())
      await s`insert into waivers.kids (waiver_id, position, first, last, dob) values (${id}, ${i}, ${first}, ${last}, ${dob}) on conflict do nothing`;
    await s`insert into waivers.visits (event_id, waiver_id, kind, at) values (${event}, ${id}, 'signed', ${p.at})`;
    if (p.cameBack) await s`insert into waivers.visits (event_id, waiver_id, kind, at) values (${events.get("sample-con")!}, ${id}, 'checked', '2026-12-24T18:30:00Z')`;
    await s`insert into waivers.copies (waiver_id, kind, status, detail) values (${id}, 'email', 'held', 'Sample person, so nothing was sent.') on conflict do nothing`;
  }
  await s`insert into waivers.settings (key, value) values ('samples', 'done') on conflict do nothing`;
}
