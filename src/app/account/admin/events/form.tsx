import { Field, labelCls, inputCls } from "@/lib/portal/ui";

type E = { signups_close_on?: string | null; title?: string; location?: string; starts_on?: string; ends_on?: string; details?: string; signup_mode?: string; max_crew?: number | null; min_hours?: string | number; drop_cutoff_hours?: number };

export default function EventFields({ e = {} }: { e?: E }) {
  return (
    <>
      <Field label="Event name" name="title" required defaultValue={e.title} />
      <Field label="Location" name="location" defaultValue={e.location} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="First day" name="starts_on" type="date" required defaultValue={e.starts_on} />
        <Field label="Last day" name="ends_on" type="date" defaultValue={e.ends_on} />
      </div>
      <label className="block">
        <span className={labelCls}>How staff sign up</span>
        <select name="signup_mode" defaultValue={e.signup_mode ?? "shift"} className={inputCls}>
          <option value="shift">By shift</option>
          <option value="event">For the whole event</option>
          <option value="both">Either way</option>
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Most crew (blank = no limit)" name="max_crew" type="number" min={1} defaultValue={e.max_crew ?? ""} />
        <Field label="Minimum hours each" name="min_hours" type="number" min={0} step="0.5" defaultValue={e.min_hours !== undefined ? Number(e.min_hours) : 0} />
        <Field label="Free drops until (hours before)" name="drop_cutoff_hours" type="number" min={0} defaultValue={e.drop_cutoff_hours ?? 72} />
      </div>
      <Field label="Sign-ups close after (optional)" name="signups_close_on" type="date" defaultValue={e.signups_close_on ?? ""} hint="After this day, only you can add people to shifts." />
      <label className="block">
        <span className={labelCls}>Details for crew (no pay or costs)</span>
        <textarea name="details" rows={4} defaultValue={e.details} className={inputCls} />
      </label>
    </>
  );
}
