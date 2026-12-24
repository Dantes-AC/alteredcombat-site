/**
 * The player waiver, word for word from Altered Combat's "Participant Waiver (2027 Draft)".
 * Change the wording only here, and change the version with it: every acceptance carries the version it was for,
 * and a waiver on an older version no longer counts as on record.
 */
export const WAIVER_VERSION = "2027 Draft, Dec 23, 2026";

/** Heading levels follow the document: 2 for the agreement's title, 3 for a section. "strong" is a bold paragraph. */
export const WAIVER_TEXT: { kind: "h2" | "h3" | "p" | "strong"; text: string }[] = [
  { kind: "p", text: "Each adult participant must accept this waiver prior to participation. A parent or legal guardian must accept this waiver on behalf of any minor participant." },
  { kind: "h2", text: "RELEASE, WAIVER OF LIABILITY, AND INDEMNIFICATION AGREEMENT" },
  { kind: "strong", text: "BY ACCEPTING THIS AGREEMENT ELECTRONICALLY, YOU ARE GIVING UP CERTAIN LEGAL RIGHTS, INCLUDING THE RIGHT TO SUE. PLEASE READ CAREFULLY." },
  { kind: "h3", text: "1. PARTIES, FORMATION, AND EFFECTIVE DATE" },
  { kind: "p", text: "This Release, Waiver of Liability, and Indemnification Agreement (“Agreement”) is entered into by the adult participant (“Participant”), and if applicable, by the Participant on behalf of any minor child, upon electronic acceptance through Altered Combat’s booking or waiver system, in favor of Altered Combat LLC (“Altered Combat,” “we,” or “us”), its owners, employees, contractors, and volunteers, and the owners and operators of the event location (“Premises”) (together, the “Protected Parties”)." },
  { kind: "p", text: "This Agreement becomes effective on the date and time of electronic acceptance, as recorded by Altered Combat’s system records. It covers every Altered Combat activity and event that Participant, or any minor child identified, takes part in from then on, until Altered Combat asks for a new one. A minor child who turns eighteen (18) must accept their own." },
  { kind: "h3", text: "2. ASSUMPTION OF RISK" },
  { kind: "p", text: "Participant acknowledges that participation in activities involving, without limitation, laser tag, virtual reality (VR), Nerf, water play, inflatables, physical movement, and similar activities involves inherent risks, including, without limitation, slips, trips, falls, collisions, physical exertion, equipment use or malfunction, environmental conditions, and the actions or negligence of others, as well as exposure to allergens, mold, fungi, bacteria, viruses, or other substances that may be present in the air, on surfaces, or within the Premises or equipment." },
  { kind: "p", text: "Nerf and water play involve being hit by foam darts, water, or other projectiles, including in the face or eyes, even with eye protection." },
  { kind: "p", text: "VR can also cause motion sickness, dizziness, disorientation, eye strain, or seizures, even in people who have never had them." },
  { kind: "p", text: "These risks can cause serious injury, including concussions, eye injuries, broken bones, permanent disability, paralysis, or death." },
  { kind: "p", text: "Participant knowingly and voluntarily assumes all such risks, whether known or unknown." },
  { kind: "h3", text: "3. RELEASE OF LIABILITY (ORDINARY NEGLIGENCE ONLY)" },
  { kind: "p", text: "To the fullest extent permitted by Arizona law, Participant releases and agrees not to sue the Protected Parties for any claims arising out of or related to participation in the activities, including claims caused in whole or in part by the ordinary negligence of the Protected Parties." },
  { kind: "p", text: "This release does not apply to gross negligence or willful misconduct." },
  { kind: "h3", text: "4. FITNESS, CONDUCT, AND COMPLIANCE" },
  { kind: "p", text: "Participant represents that they (and any minor child) are physically and medically able to participate, will follow all rules and instructions, and will stop participation if unsafe conditions arise." },
  { kind: "p", text: "Participant accepts responsibility for their own conduct and the conduct of any minor child." },
  { kind: "p", text: "In an emergency, Altered Combat may, but is not required to, give first aid, including CPR and use of an AED (defibrillator), and call 911 for Participant or any minor child. Participant is responsible for the cost of emergency care and transportation." },
  { kind: "h3", text: "5. MINORS – PARENTAL CONSENT AND INDEMNITY" },
  { kind: "p", text: "Participant acknowledges that Arizona law may restrict the enforceability of pre-injury waivers on behalf of minors. Nothing in this Agreement shall be construed as a waiver of a minor’s rights where prohibited by law." },
  { kind: "p", text: "Participant agrees to indemnify and hold harmless the Protected Parties from any claims arising out of or related to a minor’s participation." },
  { kind: "h3", text: "6. MEDIA RELEASE" },
  { kind: "p", text: "Participant grants Altered Combat permission to use photographs or video taken in connection with participation for lawful promotional purposes, without compensation." },
  { kind: "h3", text: "7. AUTHORITY AND CAPACITY" },
  { kind: "p", text: "By accepting this Agreement, Participant represents that they are at least eighteen (18) years of age and have authority to accept this Agreement for themselves and any minor child identified." },
  { kind: "h3", text: "8. GOVERNING LAW AND DISPUTE RESOLUTION" },
  { kind: "p", text: "This Agreement shall be governed by the laws of the State of Arizona." },
  { kind: "p", text: "Any dispute arising out of or related to this Agreement shall be resolved by binding arbitration in Arizona pursuant to the Federal Arbitration Act. The parties waive the right to a jury trial and to participate in class actions." },
  { kind: "h3", text: "9. ELECTRONIC ACCEPTANCE AND EXECUTION" },
  { kind: "p", text: "This Agreement is executed electronically. By accepting this Agreement through Altered Combat’s booking or waiver system, including checking an acceptance box or otherwise indicating assent, Participant represents that they had a sufficient opportunity to read this Agreement, have read and understand it, and agree to be legally bound by its terms. Participant agrees that Altered Combat’s electronic records, including timestamps, transaction records, and other system metadata, shall be admissible to establish acceptance, execution, and enforceability and shall have the same force and effect as a handwritten signature." },
];
