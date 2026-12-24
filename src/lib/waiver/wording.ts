/**
 * The player waiver, word for word from Altered Combat's "Participant Waiver (2027 Shortest Version)".
 * Change the wording only here, and change the version with it: every acceptance carries the version it was for.
 */
export const WAIVER_VERSION = "2027 Shortest Version 2, Dec 24, 2026";

/**
 * Versions that still count as on record. A signed copy always shows the version that person signed, never the newest one.
 * Preview only: version 1 stays here so the made-up players keep working. The rule for the real one is that a wording
 * change means everyone signs again, so this list becomes just WAIVER_VERSION once there's a screen that says so.
 */
export const VERSIONS_ON_RECORD = [WAIVER_VERSION, "2027 Shortest Version 1, Dec 23, 2026"];

/** Heading levels follow the document. Text between ** marks is bold there. */
export const WAIVER_TEXT: { kind: "h2" | "h3" | "p"; text: string }[] = [
  { kind: "h2", text: "Assumption of Risk and Release of Liability" },
  { kind: "p", text: "**Please read before you accept. You are giving up legal rights, including the right to sue.**" },
  { kind: "h3", text: "The risks" },
  { kind: "p", text: "Laser tag, virtual reality (VR), Nerf, water play, inflatables, and our other activities have risks. They include falls, collisions, heat, uneven or slippery ground, being hit in the face or eyes by darts, water, or other projectiles, even with eye protection, inflatables moving or collapsing, VR dizziness, motion sickness, or seizures, equipment failure, germs, allergens, and other people's negligence. **You could be seriously injured, permanently disabled, or killed.** I accept all of these risks, known or unknown." },
  { kind: "h3", text: "Release of liability" },
  { kind: "p", text: "I release Altered Combat LLC, its owners, employees, contractors, and volunteers, the event's organizers, hosts, and sponsors, the event location's owners and operators, and each of their officers, employees, and agents. I will not sue them for any injury, death, loss, or damage from these activities, **even if their ordinary negligence caused it in whole or in part**, to the fullest extent Arizona law allows. This does not cover gross negligence or willful misconduct. It also binds my family, heirs, and estate." },
  { kind: "h3", text: "Health and rules" },
  { kind: "p", text: "Everyone I am accepting for is healthy enough to play, will follow all rules and staff instructions, and will stop if anything seems unsafe. No one will play under the influence of alcohol or drugs. I am responsible for my own actions. Altered Combat may call 911, and I will pay for any emergency care." },
  { kind: "h3", text: "My children" },
  { kind: "p", text: "I am the parent or legal guardian of each child I name, and I accept this for them as far as Arizona law allows. I also give up my own claims over any injury to them. I am responsible for what they do. I will indemnify everyone released above against any claim from their participation." },
  { kind: "h3", text: "Photos and video" },
  { kind: "p", text: "Altered Combat may use photos and video of us for promotion, without payment." },
  { kind: "h3", text: "Disputes" },
  { kind: "p", text: "Arizona law and the Federal Arbitration Act apply. Any dispute, including a child's, goes to binding arbitration in Arizona instead of court, with no jury trial or class action. If any part of this waiver is not enforceable, the rest still applies." },
  { kind: "h3", text: "My agreement" },
  { kind: "p", text: "I am at least 18, and I have read and understand this. It covers every Altered Combat event and rental until I am asked for a new one. Each child must accept their own at 18. Every other adult must accept their own. Checking the box is my electronic signature, and Altered Combat's records of it are proof that I accepted." },
];
