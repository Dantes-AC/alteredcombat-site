"use server";

import { updateEventAction, addShiftsAction, deleteShiftAction, publishAction } from "./actions";
import { saveShiftAction, addShiftAction, saveRoleAction, addRoleAction, deleteRoleAction, saveTitleAction, addTitleAction, deleteTitleAction } from "./shift-table-actions";

// Owner forms on the event page run through here and hand back the page to open next, which the
// browser then loads fresh. A plain redirect from a form sometimes left the old form on screen.
const ACTIONS: Record<string, (fd: FormData) => Promise<unknown>> = {
  updateEventAction, addShiftsAction, deleteShiftAction, publishAction,
  saveShiftAction, addShiftAction, saveRoleAction, addRoleAction, deleteRoleAction, saveTitleAction, addTitleAction, deleteTitleAction,
};

export async function navRun(name: string, fd: FormData): Promise<string> {
  const fn = Object.prototype.hasOwnProperty.call(ACTIONS, name) ? ACTIONS[name] : null;
  if (!fn) return "/account/admin";
  try {
    await fn(fd);
    return "";
  } catch (e) {
    const d = (e as { digest?: unknown }).digest;
    if (typeof d === "string" && d.startsWith("NEXT_REDIRECT;")) {
      const url = d.split(";")[2] ?? "";
      return /^\/(?![\/\\])[^\\]*$/.test(url) ? url : "/account";
    }
    throw e;
  }
}
