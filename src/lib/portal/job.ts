/**
 * Reads a shift's job text, like "Host inside: cleans gear and referees", into a Title, a short Role,
 * and a description. Nothing is changed in the database; this only shapes what the table shows.
 */
export type JobParts = { title: string; role: string; description: string; note: string; known: boolean };

export function jobParts(job: string, seniorOnly: boolean): JobParts {
  const title = seniorOnly ? "Senior Event Host" : "Event Host";
  let text = job.trim();
  let note = "";
  const extra = /\s+then\s+(teardown.*)$/i.exec(text);
  if (extra) {
    note = extra[1].charAt(0).toUpperCase() + extra[1].slice(1);
    text = text.slice(0, extra.index);
  }
  const [headRaw, ...rest] = text.split(":");
  const head = headRaw.replace(/\(senior\)/i, "").trim();
  const description = rest.join(":").trim();
  const all = `${head} ${description}`.toLowerCase();
  let role = "";
  if (/floater/.test(all)) role = "Floater";
  else if (/referee/.test(all)) role = "Gear and referee";
  else if (/\bline\b/.test(all)) role = "Gear and line";
  else if (/sign-in|sign in|out front/.test(all)) role = "Sign-in";
  const known = Boolean(role);
  if (!role) role = head || text;
  return { title, role, description, note, known };
}
