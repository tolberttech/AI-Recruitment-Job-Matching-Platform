import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { AppError } from "./errors";

export interface FormState { ok?: boolean; message?: string; errors?: Record<string, string>; redirect?: string; data?: unknown }
export type Data = Record<string, string | string[] | undefined>;
type Handler = (data: Data, files: FormData) => Promise<FormState | string | void>;

export const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Wraps a server action: parses the form, turns expected failures into messages,
 * hides unexpected ones, and refreshes the page data on success. Handlers must
 * authorise the caller themselves with a guard from ./guard.
 */
export function action(handler: Handler) {
  return async (_prev: FormState, fd: FormData): Promise<FormState> => {
    const data: Data = {};
    for (const k of new Set(fd.keys())) {
      if (k.startsWith("$ACTION")) continue;
      const v = fd.getAll(k).filter((x): x is string => typeof x === "string");
      data[k] = v.length > 1 ? v : v[0];
    }
    try {
      const r = await handler(data, fd);
      revalidatePath("/", "layout");
      return typeof r === "string" ? { ok: true, message: r } : { ok: true, ...r };
    } catch (e) {
      unstable_rethrow(e);
      if (e instanceof z.ZodError) {
        const errors: Record<string, string> = {};
        for (const i of e.issues) errors[i.path.map(String).join(".")] ??= i.message;
        return { ok: false, errors, message: e.issues.length === 1 ? e.issues[0].message : "Check the highlighted fields." };
      }
      if (e instanceof AppError) return { ok: false, message: e.message };
      console.error("[action]", e);
      return { ok: false, message: "Something went wrong on our side. Please try again." };
    }
  };
}
