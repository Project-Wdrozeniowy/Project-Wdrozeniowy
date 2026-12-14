/** How long the file address lives after the click: long enough for the browser to start the save. */
const REVOKE_AFTER_MS = 1000;

/**
 * Offers a file to the user under the given name, with no request to the server: a temporary link to
 * the data in memory is clicked and removed, and its address is freed shortly after.
 */
export function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
