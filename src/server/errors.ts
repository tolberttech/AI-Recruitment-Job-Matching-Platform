/** An expected problem whose message is safe and useful to show to the user. */
export class AppError extends Error {
  constructor(message: string, public code: "invalid" | "forbidden" | "not_found" | "limit" | "rate" = "invalid") {
    super(message);
    this.name = "AppError";
  }
}
export const notFound = (what: string) => new AppError(`${what} was not found.`, "not_found");
export const forbidden = (msg = "You do not have permission to do that.") => new AppError(msg, "forbidden");
