export const finalGuid = "3ebaac74-b752-5c9f-8ddb-c298159cdb33";

// Exact identity or exact final product/version, never a substring match.
export function isFinalInstallation(registration) {
  return String(registration.PSChildName).toLowerCase() === finalGuid
    || /^MiniBiblio(?: \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)?$/i.test(String(registration.DisplayName));
}
