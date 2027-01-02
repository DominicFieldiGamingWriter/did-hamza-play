export function after(work) {
  if (typeof work === "function") void work();
}
